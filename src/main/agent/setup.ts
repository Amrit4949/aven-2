/* AI apps in the running app: the list of actions with what it needs of this computer, the change of a note through
   the window, the calls of the second door for it, and the test hook. */

import { app, type BrowserWindow } from 'electron';
import path from 'node:path';
import type { News } from '../../shared/api';
import type { AppAnswers } from '../doors';
import type { Files } from '../files/files';
import { get, testOrigin } from '../import/web';
import type { Library } from '../library/library';
import { Agent } from './agent';
import { Apps } from './apps';
import { testHook } from './hook';
import { PICTURE_MOST } from './picture';
import { shrink } from './shrink';
import { WindowDoor } from './window';

export interface AgentParts {
  library: () => Library;
  files: Files;
  win: () => BrowserWindow | null;
  tell: (news: News) => void;
  /** After an app wrote: the reader of pictures and the Drive copy hear of it. */
  wrote: () => void;
  failed: (error: unknown) => void;
}

type AgentCall = Extract<keyof AppAnswers, `agent.${string}`>;

export function setUpAgent(parts: AgentParts) {
  /** The window listens for what an app asks. */
  let listens = false;
  const win = parts.win;
  const door = new WindowDoor({ ready: () => listens && win() !== null && !win()!.isDestroyed(), tell: parts.tell });
  /** Folders a picture may be taken from: the owner's own. */
  const folders = () =>
    (['pictures', 'downloads', 'desktop', 'documents'] as const).flatMap((name) => {
      try {
        return [app.getPath(name)];
      } catch {
        return [];
      }
    });
  const changed = new Set<string>();
  let telling: NodeJS.Timeout | undefined;
  const agent = new Agent({
    library: parts.library,
    apps: new Apps(path.join(app.getPath('userData'), 'ai-apps.json')),
    window: door,
    wrote: (noteId) => {
      parts.wrote();
      if (noteId) changed.add(noteId);
      // Many changes in a row are told at once: the window reads its lists anew after each telling.
      telling ??= setTimeout(() => {
        telling = undefined;
        parts.tell({ about: 'agent', ask: 'changed', noteIds: [...changed] });
        changed.clear();
      }, 300);
    },
    failed: parts.failed,
    keepPicture: async (bytes, name, from) => (await parts.files.add(bytes, name, from)).id,
    fetchPicture: async (url) => {
      const got = await get(url, { test: testOrigin(process.env), accept: 'image/*', most: PICTURE_MOST });
      return { bytes: got.bytes, url: got.url };
    },
    folders,
    shrink,
  });
  testHook(process.env, agent);

  const calls: Pick<AppAnswers, AgentCall> = {
    'agent.state': () => agent.state(),
    'agent.turn': (at, on) => agent.turn(at, on),
    'agent.letOn': (id) => agent.letOn(id),
    'agent.readOnly': (id, on) => agent.readOnly(id, on),
    'agent.disconnect': (id) => agent.disconnect(id),
    'agent.log': (offset) => agent.log(offset),
    'agent.undo': (id) => agent.undo(id),
    'agent.ready': () => {
      listens = true;
    },
    'agent.answer': (token, how) => door.answer(String(token), how),
    'agent.plan': (token) => door.plan(String(token)),
    'agent.commit': (token, doc) => door.commit(String(token), doc),
    'agent.shown': (token) => door.shown(String(token)),
  };
  return {
    calls,
    /** The window went, or is loaded anew. */
    deaf: () => {
      listens = false;
      door.closed();
    },
    close: () => agent.close(),
  };
}
