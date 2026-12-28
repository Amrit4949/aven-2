/* A made-up library with every kind of thing an AI app may meet, and the list of actions on it, called directly, as
   both doors of phase 13b will call it. No window: a change is written at once. */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Agent } from '../../src/main/agent/agent';
import { Apps } from '../../src/main/agent/apps';
import type { Answer } from '../../src/main/agent/types';
import { WindowDoor } from '../../src/main/agent/window';
import { Library } from '../../src/main/library/library';
import type { AgentDoor } from '../../src/shared/agent';
import type { DocNode, NoteDoc } from '../../src/shared/doc/types';
import { packPoints } from '../../src/shared/ink/points';
import { pngOf } from './pictures';

export const t = (text: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): DocNode => ({
  type: 'text',
  text,
  ...(marks.length ? { marks: marks as DocNode['marks'] } : {}),
});
export const p = (bid: string | null, ...content: DocNode[]): DocNode => ({
  type: 'paragraph',
  ...(bid ? { attrs: { bid } } : {}),
  ...(content.length ? { content } : {}),
});
const cell = (type: string, text: string): DocNode => ({ type, content: [p(null, t(text))] });

export interface Kit {
  dir: string;
  lib: Library;
  agent: Agent;
  apps: Apps;
  /** Ids of the notes made: `money` holds most kinds of blocks, `hindi` words in Hindi. */
  ids: {
    money: string;
    hindi: string;
    book: string;
    picture: string;
    recording: string;
    comment: string;
    task: string;
  };
  /** The folders a picture may be taken from. */
  folders: string[];
  fetched: string[];
  /** Errors that were no refusal: none is expected. */
  failures: unknown[];
  call: (name: string, input?: unknown, app?: string, door?: AgentDoor) => Promise<Record<string, unknown>>;
  close: () => void;
}

export function makeKit(clock?: () => number): Kit {
  const dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'agent-'));
  const lib = new Library(path.join(dir, 'Library'), clock ? { now: clock } : {});
  const book = lib.saveNotebook({ name: 'Polity' }).id;
  lib.saveNotebook({ name: 'भूगोल' });
  const picture = lib.addFile(pngOf(40, 30), { kind: 'picture', name: 'map', mime: 'image/png', width: 40, height: 30 }).id; // prettier-ignore
  const recording = lib.addFile(Buffer.from('made up sound'), { kind: 'recording', name: 'Class', mime: 'audio/webm', seconds: 723 }).id; // prettier-ignore
  const comment = 'c-money';
  const doc: NoteDoc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { bid: 'h1', level: 2 }, content: [t('Article 110')] },
      p('p1', t('A Money Bill starts in the '), t('Lok Sabha', { type: 'bold' }), t(' only.')),
      p('p2', t('The Rajya Sabha has '), t('fourteen days', { type: 'highlight', attrs: { color: 'green' } }, { type: 'comment', attrs: { id: comment } }), t(' to return it, '), t('see', { type: 'underline', attrs: { color: 'red' } }), t(' below', { type: 'textStyle', attrs: { color: 'blue', size: 20 } }), t('.')), // prettier-ignore
      { type: 'table', attrs: { bid: 'tab' }, content: [{ type: 'tableRow', content: [cell('tableHeader', 'House'), cell('tableHeader', 'Power')] }, { type: 'tableRow', content: [cell('tableCell', 'Lok Sabha'), cell('tableCell', 'Full')] }] }, // prettier-ignore
      { type: 'details', attrs: { bid: 'q1' }, content: [{ type: 'detailsSummary', content: [t('Who certifies it?')] }, { type: 'detailsContent', content: [p('p3', t('The Speaker.'))] }] }, // prettier-ignore
      { type: 'drawing', attrs: { bid: 'dr', height: 360, paper: 'ruled', ink: [{ tool: 'pen', size: 2, color: 'red', pts: packPoints([{ x: 10, y: 10, p: 0.5 }, { x: 500, y: 200, p: 0.6 }], 10) }] } }, // prettier-ignore
      p('p4', { type: 'recording', attrs: { id: recording, name: 'Class of Monday' } }),
      p('p5', t('A map: '), { type: 'picture', attrs: { id: picture, caption: 'the two arms' } }),
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('p6', t('One'))] }, { type: 'listItem', content: [p('p7', t('Two'))] }] }, // prettier-ignore
      p('p8', t('ringed', { type: 'ring', attrs: { color: 'red' } }), t(' and '), t('penned', { type: 'ink', attrs: { id: 'i1', color: 'red', strokes: [] } })), // prettier-ignore
    ],
  };
  const money = lib.createNote({ title: 'Money Bill', notebookId: book, doc, tags: ['polity', 'revise'] }).id;
  lib.saveComment(money, { id: comment, quote: 'fourteen days', text: 'Check the article.' });
  const hindi = lib.createNote({ title: 'संघ की कार्यपालिका', notebookId: book, doc: { type: 'doc', content: [p('hn', t('अनुच्छेद 52: भारत का एक राष्ट्रपति होगा'))] } }).id; // prettier-ignore
  const task = lib.addTask('Revise Article 110', '2026-12-31', money).id;
  const folders = [path.join(dir, 'Pictures'), path.join(dir, 'Documents')];
  folders.forEach((f) => mkdirSync(f));
  const fetched: string[] = [];
  const failures: unknown[] = [];
  const apps = new Apps(path.join(dir, 'ai-apps.json'), clock);
  const agent = new Agent({
    library: () => lib,
    apps,
    window: new WindowDoor({ ready: () => false, tell: () => undefined }),
    wrote: () => undefined,
    failed: (e) => failures.push(e),
    keepPicture: async (bytes) => lib.addFile(bytes, { kind: 'picture', name: 'got', mime: 'image/png' }).id,
    fetchPicture: async (url) => {
      fetched.push(url);
      return { bytes: pngOf(20, 20, 7), url };
    },
    folders: () => folders,
    shrink: async () => ({ mimeType: 'image/png', mime: 'image/png', data: 'AAAA' }) as Answer['picture'] & object,
    ...(clock ? { now: clock } : {}),
  });
  agent.turn('here', true);
  // Online an app is let in once by the owner and is then its sign-in, here one for each name.
  const call: Kit['call'] = async (name, input = {}, app = 'Claude', door = 'here') => {
    const signin = `in-${app}`;
    if (door === 'online' && !apps.find({ door, name: app, signin })) apps.letIn(signin, app, `client-${app}`);
    return (await agent.call(door, app, name, input, signin)).result;
  };
  const kit: Kit = {
    dir,
    lib,
    agent,
    apps,
    ids: { money, hindi, book, picture, recording, comment, task },
    folders,
    fetched,
    failures,
    call,
    close: () => {
      kit.lib.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
  };
  return kit;
}

/** Every row of every table of the library, but the search index's own parts. */
export function rows(lib: Library): string[] {
  const tables = (lib.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'find_%' ORDER BY name").all() as { name: string }[]).map((x) => x.name); // prettier-ignore
  return tables.flatMap(
    (table) =>
    lib.db
      .prepare(`SELECT * FROM ${table}`)
      .all()
      .map((r) => `${table} ${JSON.stringify(r, (_k, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString('base64') : v))}`), // prettier-ignore
  );
}

/** Every file of the library, byte for byte; the file SQLite shares its readers' places in is no part of it. */
export function bytes(folder: string, from = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(folder)) return out;
  for (const e of readdirSync(path.join(folder, from), { withFileTypes: true })) {
    const rel = from ? `${from}/${e.name}` : e.name;
    if (e.isDirectory()) for (const [k, v] of bytes(folder, rel)) out.set(k, v);
    else if (!e.name.endsWith('-shm')) out.set(rel, createHash('sha256').update(readFileSync(path.join(folder, rel))).digest('hex')); // prettier-ignore
  }
  return out;
}

/** A note as it is kept, but for its `rev`, which only goes up. */
export const noteRow = (lib: Library, id: string): Record<string, unknown> => {
  const { rev: _rev, ...row } = lib.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as Record<string, unknown>;
  return row;
};
