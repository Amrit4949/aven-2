/* Bringing in, against a real library and the real keeping of files; only the reading page, which needs a browser,
   is stood in for. The safety copy comes before the first write, a power cut loses only what the same file brings
   again, a page that breaks over one note does not take the next ones with it, and nothing is left out without a
   word. All made up. */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Files } from '../src/main/files/files';
import { runImport, type Tools } from '../src/main/import/bring';
import type { ReadingPage } from '../src/main/import/page';
import { Library } from '../src/main/library/library';
import type { DocNode } from '../src/shared/doc/types';
import { readMarkdown } from '../src/shared/import/markdown';
import { enex, md5, noteXml, png, resource } from './fixtures/incoming.mjs';

vi.mock('electron', () => ({}));

let dir: string;
let lib: Library;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aven-bring-'));
  lib = new Library(path.join(dir, 'Library'));
});
afterEach(() => {
  lib.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const line = (text: string): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
/** The words of a note and the pictures it names, as the reading page would hand them over. */
const page = (over: Partial<ReadingPage> = {}): ReadingPage => ({
  file: (words, _kind, name) =>
    Promise.resolve({ ...readMarkdown(words, name, () => ({ tag: 'body', attrs: {}, kids: [] })), plain: false }),
  note: (content) => {
    const media = [...content.matchAll(/hash="([0-9a-f]{32})"/g)].map((m): DocNode => ({ type: 'paragraph', content: [{ type: 'picture', attrs: { id: null, src: `aven-media:${m[1]}` } }] })); // prettier-ignore
    const words = content.replace(/<[^>]*>/g, ' ').trim();
    return Promise.resolve({ blocks: [line(words), ...media], refs: [], lost: 0, locked: 0, plain: false });
  },
  web: () => Promise.reject(new Error('not asked here')),
  close: () => undefined,
  ...over,
});
const tools = (over: Partial<Tools> = {}): Tools => ({
  library: () => lib,
  files: new Files(
    dir,
    () => lib,
    () => null,
  ),
  page: () => Promise.resolve(page()),
  tell: () => undefined,
  stop: () => false,
  ...over,
});
const given = (name: string, bytes: string | Buffer): string => {
  const file = path.join(dir, 'given', name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  return file;
};
const bring = async (chosen: string, over: Partial<Tools> = {}) =>
  (await runImport([chosen], { into: { id: 'inbox' }, again: false }, tools(over))).report;
const titles = () => (lib.db.prepare('SELECT title FROM notes ORDER BY title').all() as { title: string }[]).map((n) => n.title); // prettier-ignore
const textOf = (title: string) =>
  (lib.db.prepare('SELECT text FROM notes WHERE title = ?').get(title) as { text: string }).text;
const said = (problems: { name: string; what: string }[]) => problems.map((p) => `${p.name}: ${p.what}`);

test('the safety copy is made before anything is written, a picture too', async () => {
  given('pics/map.png', png(20, 20, 1));
  given('A.md', '![map](pics/map.png)\n\nWords.');
  await bring(path.join(dir, 'given'));
  const [copy] = readdirSync(lib.backups).filter((n) => n.startsWith('before-bringing-in-'));
  const db = new DatabaseSync(path.join(lib.backups, copy!), { readOnly: true });
  const count = (table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect([count('files'), count('notes')]).toEqual([0, 0]);
  db.close();
  expect(lib.db.prepare('SELECT count(*) AS n FROM files').get()).toEqual({ n: 1 });
});

test('looking writes nothing, not even a safety copy', async () => {
  given('pics/map.png', png(20, 20, 1));
  given('A.md', '![map](pics/map.png)\n\nWords.');
  given('B.enex', enex([noteXml({ title: 'E', content: 'x', resources: [resource(png(9, 9), 'image/png', 'a.png')] })])); // prettier-ignore
  const { look } = await runImport([path.join(dir, 'given')], null, tools());
  expect(look).toMatchObject({ notes: 2, pictures: 2 });
  expect(titles()).toEqual([]);
  expect(readdirSync(lib.backups)).toEqual([]);
  expect(readdirSync(lib.files)).toEqual([]);
});

test('after a power cut at any note the same file brings what was lost, and only that', async () => {
  const pictures = Array.from({ length: 24 }, (_, i) => png(12, 12, i));
  const title = (i: number) => `Note ${String(i).padStart(2, '0')}`;
  const file = given(
    'All.enex',
    enex(
      pictures.map(
        (bytes, i) =>
        noteXml({ title: title(i), content: `<div>Endof${i}.</div><en-media hash="${md5(bytes)}"/>`, resources: [resource(bytes, 'image/png', `${i}.png`)] }), // prettier-ignore
      ),
    ),
  );
  const mine = lib.createNote({ title: 'My own', doc: { type: 'doc', content: [line('was here before')] } });
  lib.close();
  const start = path.join(dir, 'start');
  copyFileSync(path.join(dir, 'Library', 'library.db'), start);
  const live = path.join(dir, 'Library', 'library.db');
  const kept: number[] = [];
  for (const at of [1, 9, 10, 11, 17, 20, 23]) {
    for (const end of ['-wal', '-shm']) rmSync(live + end, { force: true });
    copyFileSync(start, live);
    rmSync(path.join(dir, 'Library', 'files'), { recursive: true, force: true });
    lib = new Library(path.join(dir, 'Library'));
    // The library and its journal as they lay on the disk last: what came after that goes with the power.
    const safe = path.join(dir, 'safe');
    let dead = false;
    const lies = () => {
      for (const end of ['', '-wal']) {
        rmSync(safe + end, { force: true });
        if (existsSync(live + end)) copyFileSync(live + end, safe + end);
      }
    };
    lies();
    const real = lib.onDisk.bind(lib);
    lib.onDisk = async () => {
      await real();
      if (!dead) lies();
    };
    const cut = bring(file, {
      tell: (_done, _total, notes) => {
        if (notes < at) return;
        dead = true;
        throw new Error('[full] the power went');
      },
    });
    await expect(cut).rejects.toThrow('the power went');
    lib.close();
    for (const end of ['', '-wal', '-shm']) rmSync(live + end, { force: true });
    for (const end of ['', '-wal']) if (existsSync(safe + end)) copyFileSync(safe + end, live + end);
    // And a torn end, half of what was on its way.
    if (existsSync(`${live}-wal`))
      writeFileSync(`${live}-wal`, Buffer.concat([readFileSync(`${live}-wal`), Buffer.alloc(3000, 7)]));

    lib = new Library(path.join(dir, 'Library'));
    expect(lib.sound()).toBe(true);
    expect(textOf('My own')).toBe('was here before');
    const left = titles().length - 1;
    kept.push(left);
    expect(await bring(file), `cut at note ${at}`).toMatchObject({ notes: 24 - left, already: left, problems: [] });
    expect(titles()).toEqual(['My own', ...pictures.map((_, i) => title(i))]);
    for (const [i, bytes] of pictures.entries()) {
      expect(textOf(title(i))).toContain(`Endof${i}.`);
      const id = (lib.db.prepare('SELECT f.id FROM files f JOIN note_files u ON u.fileId = f.id JOIN notes n ON n.id = u.noteId WHERE n.title = ?').get(title(i)) as { id: string }).id; // prettier-ignore
      expect(readFileSync(lib.fileOf(id)!.path).equals(bytes)).toBe(true);
    }
    expect(lib.readNote(mine.id).updatedAt).toBe(mine.updatedAt);
    expect(await bring(file)).toMatchObject({ notes: 0, already: 24 });
    lib.close();
  }
  lib = new Library(path.join(dir, 'Library'));
  // Some were lost and some were not: the trial tried both.
  expect(kept).toEqual([0, 0, 10, 10, 10, 20, 20]);
}, 60_000);

test('a reading page that breaks over one note does not take the next ones with it', async () => {
  for (const name of ['a', 'b', 'c', 'd']) given(`${name}.md`, `Words of ${name}.`);
  let opened = 0;
  const closed = vi.fn();
  const breaking = () => {
    opened += 1;
    let gone = false;
    const own = page();
    return Promise.resolve(
      page({
        file: (words, kind, name) => {
          if (name === 'b.md') gone = true;
          return gone ? Promise.reject(new Error('The reading page is gone')) : own.file(words, kind, name);
        },
        close: closed,
      }),
    );
  };
  const report = await bring(path.join(dir, 'given'), { page: breaking });
  expect(titles()).toEqual(['a', 'c', 'd']);
  expect(said(report.problems)).toEqual(['b.md: cannot-read']);
  expect([opened, closed.mock.calls.length]).toEqual([2, 2]);
});

test('no word of a title is lost, however long it is', async () => {
  const long = `${'The council of ministers '.repeat(20)}ends with the ibis 🦦`;
  given('A.enex', enex([noteXml({ title: long, content: '<div>Body.</div>' })]));
  given('B.md', `# ${long}\n\nBody.`);
  await bring(path.join(dir, 'given'));
  for (const title of titles()) {
    expect(title.length).toBeLessThanOrEqual(300);
    expect(title.endsWith('…')).toBe(true);
    expect(textOf(title)).toContain('ends with the ibis 🦦');
    expect(textOf(title)).toContain('Body.');
  }
  expect(titles()).toHaveLength(2);
});

test('a part of an exported note that Aven does not know is named, and its words are kept', async () => {
  const note = noteXml({ title: 'T', content: '<div>Body.</div>' }).replace(
    '</note>',
    '<reminder><title>Buy the ibis book</title><state>open</state></reminder></note>',
  );
  const report = await bring(given('A.enex', enex([note])));
  expect(titles()).toEqual(['T']);
  expect(textOf('T')).toContain('title: Buy the ibis book');
  expect(textOf('T')).toContain('state: open');
  expect(said(report.problems)).toEqual(['A.enex: T: part']);
});

test('all that cannot come in is counted, also beyond those that are named', async () => {
  for (let i = 0; i < 520; i += 1) given(`${i}.xyz`, 'x');
  given('A.md', 'Words.');
  const report = await bring(path.join(dir, 'given'));
  expect([report.notes, report.problems.length, report.more]).toEqual([1, 500, 20]);
});
