/* Links to headings, contents lists and videos on their way out as Markdown and in again: each link leads to the very
   heading it led to, also where another says the same, or to none; and no word is added. All made up. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { withIds } from '../src/editor/openDoc';
import { Files } from '../src/main/files/files';
import { runImport, type Tools } from '../src/main/import/bring';
import type { ReadingPage } from '../src/main/import/page';
import { Library } from '../src/main/library/library';
import { headingsOf } from '../src/shared/doc/headings';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import { readMarkdown } from '../src/shared/import/markdown';
import { anchorsOf } from '../src/shared/markdown/anchors';
import { writeMarkdown } from '../src/shared/markdown/write';

vi.mock('electron', () => ({}));

let dir: string;
let lib: Library;
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'aven-heads-'));
  mkdirSync(path.join(dir, 'given', 'files'), { recursive: true });
  lib = new Library(path.join(dir, 'Library'));
});
afterEach(() => {
  lib.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const page = {
  file: (words: string, _kind: string, name: string) =>
    Promise.resolve({ ...readMarkdown(words, name, () => ({ tag: 'body', attrs: {}, kids: [] })), plain: false }),
  close: () => undefined,
} as unknown as ReadingPage;
const tools = (): Tools => ({
  library: () => lib,
  files: new Files(
    dir,
    () => lib,
    () => null,
  ),
  page: () => Promise.resolve(page),
  tell: () => undefined,
  stop: () => false,
});
const give = (name: string, words: string) => writeFileSync(path.join(dir, 'given', name), words);
const bring = async (again = false) =>
  (await runImport([path.join(dir, 'given')], { into: { id: 'inbox' }, again }, tools())).report;

const t = (text: string): DocNode => ({ type: 'text', text });
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
const h = (bid: string, text: string, level = 2): DocNode => ({ type: 'heading', attrs: { bid, level }, content: [t(text)] }); // prettier-ignore
const link = (id: string, title: string, anchor: string): DocNode => ({ type: 'noteLink', attrs: { id, title, anchor, label: null } }); // prettier-ignore

const inNote = (node: DocNode, type: string): DocNode[] => [
  ...(node.type === type ? [node] : []),
  ...(node.content ?? []).flatMap((n) => inNote(n, type)),
];
const came = (title: string) =>
  lib.db.prepare('SELECT id, doc, text FROM notes WHERE title = ? ORDER BY rowid DESC').get(title) as { id: string; doc: string; text: string }; // prettier-ignore
/** The place among the headings of `title` that a link leads to; -1: none. */
const leads = (to: DocNode, title: string): number => {
  const note = came(title);
  expect(to.attrs!.id).toBe(note.id);
  return headingsOf(withIds(JSON.parse(note.doc) as NoteDoc)).findIndex((x) => x.bid === to.attrs!.anchor);
};

const rivers: NoteDoc = {
  type: 'doc',
  content: [
    { type: 'contents', attrs: { look: 'numbers', depth: 3 } },
    h('a', 'Rivers', 1), // as the title of the note
    h('b', 'Delta'),
    p(t('of one')),
    h('c', 'Delta'),
    p(t('of the other')),
    h('d', 'गंगा की सहायक नदियाँ'),
    p(t('See '), link('rivers', 'Rivers › Delta', 'c')),
  ],
};
const list: NoteDoc = {
  type: 'doc',
  content: [
    p(link('rivers', 'Rivers › Rivers', 'a')),
    p(link('rivers', 'Rivers › Delta', 'b')),
    p(link('rivers', 'Rivers › Delta', 'c')),
    p(link('rivers', 'Rivers › गंगा की सहायक नदियाँ', 'd')),
    p({ type: 'video', attrs: { id: 'v', name: 'Class on rivers.mp4' } }),
    p({ type: 'video', attrs: { id: 'w', name: 'Map.webm' } }),
  ],
};
const out = (title: string, own: string, doc: NoteDoc) =>
  writeMarkdown(doc, {
    file: (id) => (id === 'v' ? 'files/one.mp4' : 'files/two.webm'),
    note: (id) => (id === own ? null : id === 'rivers' ? 'Rivers.md' : null),
    own,
    heading: (_id, anchor) => anchorsOf('Rivers', rivers)(anchor),
    head: { title, notebook: 'Inbox', tags: [], createdAt: 1, updatedAt: 2 },
  });

test('a link to a heading comes back to the very heading it led to', async () => {
  give('Rivers.md', out('Rivers', 'rivers', rivers));
  give('List.md', out('List', 'list', list));
  for (const name of ['files/one.mp4', 'files/two.webm']) give(name, `made-up ${name}`);
  const report = await bring();
  expect(report.problems).toEqual([]);
  const links = inNote(JSON.parse(came('List').doc) as DocNode, 'noteLink');
  expect(links.map((l) => leads(l, 'Rivers'))).toEqual([0, 1, 2, 3]);
  // It goes on saying the note and the heading of today.
  expect(links.map((l) => l.attrs!.label)).toEqual([null, null, null, null]);
  expect(links[1]!.attrs!.title).toBe('Rivers › Delta');
  // The contents list is a list of links to the same four, and the note's own link stands.
  const own = inNote(JSON.parse(came('Rivers').doc) as DocNode, 'noteLink');
  expect(own.map((l) => leads(l, 'Rivers'))).toEqual([0, 1, 2, 3, 2]);
  for (const title of ['Rivers', 'List']) expect(came(title).text).not.toMatch(/#|not there/);
});

test('a video comes back as a video, also a webm', async () => {
  give('List.md', out('List', 'list', list));
  for (const name of ['files/one.mp4', 'files/two.webm']) give(name, `made-up ${name}`);
  // Not one Aven wrote: a file as before.
  give('Other.md', '[a talk](files/one.mp4)\n');
  await bring();
  const videos = inNote(JSON.parse(came('List').doc) as DocNode, 'video');
  expect(videos.map((v) => v.attrs!.name)).toEqual(['Class on rivers.mp4', 'Map.webm']);
  expect(lib.filesInfo([String(videos[0]!.attrs!.id)])).toHaveLength(1);
  expect(inNote(JSON.parse(came('Other').doc) as DocNode, 'attachment')).toHaveLength(1);
});

test('what names no heading leads to none, and one of a note that is here already to the heading it has now', async () => {
  give('Rivers.md', '# Rivers\n\n## Delta\n\nwords\n');
  await bring();
  const id = came('Rivers').id;
  const doc = withIds(lib.readNote(id).doc);
  const delta = doc.content.find((n) => n.type === 'heading')!;
  const first: NoteDoc = { type: 'doc', content: [h('new', 'Source'), ...doc.content] };
  lib.saveNote(id, { doc: first }, lib.readNote(id).rev);
  give('More.md', '[the delta](Rivers.md#delta) [Rivers › Gone](Rivers.md#gone) [note](Rivers.md) [x](#nowhere)\n');
  const report = await bring();
  const [there, gone, plain] = inNote(JSON.parse(came('More').doc) as DocNode, 'noteLink');
  expect(there!.attrs).toMatchObject({ id, anchor: delta.attrs!.bid, label: 'the delta' });
  expect(gone!.attrs).toMatchObject({ title: 'Rivers › Gone', anchor: 'gone', label: null });
  expect(lib.headingNames([[id, 'gone']])).toEqual([null]);
  expect(plain!.attrs!.anchor ?? null).toBeNull();
  expect(report.problems).toEqual([{ name: 'More.md', what: 'no-file' }]);
});
