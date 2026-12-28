/* AI apps in the running app: the list of actions with what it needs of this computer, the change of a note through
   the window, the door on this computer, the calls of the second door for Settings, and the test hook. */

import { app, shell, type BrowserWindow } from 'electron';
import path from 'node:path';
import { DOOR_VERSION, SAID, type DoorAnswer, type DoorRequest } from '../../shared/agent/door';
import type { News } from '../../shared/api';
import type { AppAnswers } from '../doors';
import type { Files } from '../files/files';
import { get, testOrigin } from '../import/web';
import type { Library } from '../library/library';
import { Agent } from './agent';
import { appName } from './appName';
import { Apps } from './apps';
import { addExtension, otherLines } from './extension';
import { testHook } from './hook';
import { PICTURE_MOST } from './picture';
import { PipeDoor } from './pipeDoor';
import { shrink } from './shrink';
import { Refusal } from './types';
import { WindowDoor } from './window';

export interface AgentParts {
  library: () => Library;
  files: Files;
  win: () => BrowserWindow | null;
  tell: (news: News) => void;
  /** After an app wrote: the reader of pictures and the Drive copy hear of it. */
  wrote: () => void;
  failed: (error: unknown) => void;
  /** Where the server and the extension file lie that AI apps on this computer are given. */
  folder: string;
}

/** A call that comes while Aven is starting waits so long for its window, so that no change passes it by. */
const WINDOW_WAIT = 15_000;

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
  const data = app.getPath('userData');
  const apps = new Apps(path.join(data, 'ai-apps.json'));
  const agent = new Agent({
    library: parts.library,
    apps,
    window: door,
    front: () => {
      const w = win();
      if (!w) return;
      // In front, but without the keyboard where that can be: the owner may be writing in the app that asked.
      if (w.isMinimized()) w.restore();
      else if (!w.isVisible()) w.showInactive();
      w.setAlwaysOnTop(true);
      w.setAlwaysOnTop(false);
      w.moveTop();
    },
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

  /** One call that came through the pipe. */
  const answer = async (request: DoorRequest): Promise<DoorAnswer> => {
    if (apps.on('here')) {
      if (request.door < DOOR_VERSION) return { ok: false, said: SAID.old };
      if (request.door > DOOR_VERSION) return { ok: false, said: SAID.newer };
      for (const end = Date.now() + WINDOW_WAIT; !listens && Date.now() < end;)
        await new Promise((done) => setTimeout(done, 100));
    }
    try {
      const got = await agent.call('here', appName(request.app), request.name, request.input);
      return { ok: true, ...got };
    } catch (e) {
      return { ok: false, said: e instanceof Refusal ? e.message : SAID.failed };
    }
  };
  const pipe = new PipeDoor({
    folder: data,
    program: process.execPath,
    // An Aven that is not installed is Electron with this project's folder.
    args: app.isPackaged ? [] : [app.getAppPath(), ...process.argv.filter((a) => a === '--no-sandbox')],
    on: () => apps.on('here'),
    answer,
    failed: parts.failed,
  });
  pipe.set();

  const calls: Pick<AppAnswers, AgentCall> = {
    'agent.state': () => agent.state(),
    'agent.turn': (at, on) => {
      const state = agent.turn(at, on);
      pipe.set();
      return state;
    },
    'agent.add': () => addExtension(parts.folder, app.getPath('downloads'), (file) => shell.openPath(file)),
    'agent.other': () => otherLines(parts.folder),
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
    close: () => {
      pipe.close();
      agent.close();
    },
  };
}
