/* Hindi words written with a joiner in them (U+200D, U+200C), as some keyboards put it there: found by the same word
   without it, and the other way round, marked whole as the note has them, and no note changed. And a library of the
   versions before, brought up to date: every row as it was, and the safety copy made first. Every word is made up. */

import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findIn, replaceHits } from '../src/editor/plugins/find';
import { noteSchema } from '../src/editor/schema';
import { Library } from '../src/main/library/library';
import { copyIsSound, openCopy } from '../src/main/library/safety';
import { migrate, MIGRATIONS } from '../src/main/library/schema';
import type { NoteDoc } from '../src/shared/doc/types';
import { CLOSE, finder, markAll, OPEN } from '../src/shared/search/found';
import { withoutJoiners } from '../src/shared/text/joiners';

const ZWJ = '\u200d';
const ZWNJ = '\u200c';
const PLAIN = 'क्षेत्र';
const WITH = `क्${ZWJ}षेत्र`;
const APART = `क्${ZWNJ}षेत्र`;
const doc = (...lines: string[]): NoteDoc => ({
  type: 'doc',
  content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'joiners-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
const seen = (marked: string | null | undefined) =>
  marked?.replaceAll(OPEN, '⟨').replaceAll(CLOSE, '⟩') ?? marked ?? null;

describe('in the library', () => {
  let lib: Library;
  beforeEach(() => {
    lib = new Library(path.join(dir, 'lib'));
  });
  afterEach(() => lib.close());
  const titles = (query: string) =>
    lib
      .list({ query })
      .notes.map((n) => n.title)
      .sort();
  const marks = (query: string) => lib.list({ query }).notes.map((n) => seen(n.found?.text));

  it('each way of writing finds every other, marked whole as the note has it', () => {
    for (const [title, word] of [
      ['a', PLAIN],
      ['b', WITH],
      ['c', APART],
    ] as const)
      lib.createNote({ title, doc: doc(`यह ${word}ीय नीति है`) });
    for (const typed of [PLAIN, WITH, APART, `"${WITH}ीय नीति"`, 'क्षे', `क्${ZWJ}षे`]) {
      expect(titles(typed)).toEqual(['a', 'b', 'c']);
      const all = marks(typed).join('\n');
      for (const word of [PLAIN, WITH, APART])
        expect(all).toContain(typed.startsWith('"') ? `⟨${word}ीय नीति⟩` : `⟨${word}ीय⟩`);
    }
    // Inside a word too: no word begins so.
    for (const typed of ['षेत्रीय', `त्${ZWJ}रीय`]) {
      expect(titles(typed)).toEqual(['a', 'b', 'c']);
      expect(marks(typed).join('\n')).toContain(`⟨${WITH}ीय⟩`);
    }
    expect(titles(`-${PLAIN}ीय नीति`)).toEqual([]);
  });

  it('far down in a long note, in a title, a picture, a tag and a notebook', () => {
    lib.saveNotebook({ id: 'z', name: `${WITH} अध्ययन` });
    lib.createNote({ title: 'long', doc: doc(`${'पहले के शब्द '.repeat(900)}${WITH} बाद के शब्द`) });
    lib.createNote({ title: `${WITH} का नाम`, doc: doc('x') });
    lib.createNote({ title: 'tag', doc: doc('x'), tags: [WITH], notebookId: 'z' });
    const words = `पंचायत ${WITH}\nसभा`;
    const { id } = lib.addFile(Uint8Array.of(1, 2, 3), { kind: 'picture', mime: 'image/png', words });
    const picture = { type: 'paragraph', content: [{ type: 'picture', attrs: { id } }] };
    lib.createNote({ title: 'slide', doc: { type: 'doc', content: [picture] } });
    const { notes } = lib.list({ query: PLAIN });
    const by = new Map(notes.map((n) => [n.title, n.found]));
    expect(notes).toHaveLength(4);
    expect(seen(by.get('long')!.text)).toContain(`⟨${WITH}⟩`);
    expect(seen(by.get(`${WITH} का नाम`)!.title)).toBe(`⟨${WITH}⟩ का नाम`);
    expect(by.get('tag')).toMatchObject({ in: 'tags', text: `#${OPEN}${WITH}${CLOSE}` });
    expect(by.get('slide')).toMatchObject({ in: 'picture', text: `पंचायत ${OPEN}${WITH}${CLOSE} सभा` });
    for (const typed of [`#${PLAIN}`, `tag:${APART}`, `in:${PLAIN}`]) expect(titles(typed)).toEqual(['tag']);
    // Choosing a note to link to asks for its name in the same way.
    expect(lib.linkChoices(`${PLAIN} का`, '').map((c) => c.name)).toEqual([`${WITH} का नाम`]);
    // After a tag is renamed the search still knows the words in the picture.
    lib.addTag(notes.find((n) => n.title === 'slide')!.id, 'old');
    lib.renameTag('old', 'new');
    expect(titles(PLAIN)).toContain('slide');
  });

  it('after a figure too, where the index and the marks once did not agree', () => {
    lib.createNote({ title: 'a', doc: doc(`भाग 2${ZWNJ}षेत्र और`) });
    expect(marks(`2षे`)).toEqual([`भाग ⟨2${ZWNJ}षेत्र⟩ और`]);
    expect(marks('षेत्र')).toEqual([`भाग ⟨2${ZWNJ}षेत्र⟩ और`]);
  });

  it('no note loses a joiner by it', () => {
    const { id } = lib.createNote({ title: WITH, doc: doc(`${WITH} और ${APART}`) });
    lib.list({ query: PLAIN });
    const note = lib.readNote(id);
    expect(note).toMatchObject({ title: WITH, rev: 1 });
    expect(note.doc).toEqual(doc(`${WITH} और ${APART}`));
    expect(lib.db.prepare('SELECT text FROM notes').get()).toEqual({ text: `${WITH} और ${APART}` });
  });
});

describe('in a text', () => {
  const at = (words: string[], phrases: string[], text: string) => seen(markAll(text, finder(words, phrases)!));

  it('a joiner does not end a word, and is no space', () => {
    expect(at(['षेत्र'], [], `${WITH} षेत्र`)).toBe(`${WITH} ⟨षेत्र⟩`);
    expect(at([], ['राम लीला'], `राम${ZWNJ}लीला, राम लीला`)).toBe(`राम${ZWNJ}लीला, ⟨राम लीला⟩`);
    expect(at([], ['राम'], `राम${ZWNJ}लीला राम${ZWJ} राम`)).toBe(`राम${ZWNJ}लीला ⟨राम${ZWJ}⟩ ⟨राम⟩`);
  });

  it('an emoji keeps the joiners that hold it together', () => {
    const family = `👨${ZWJ}👩${ZWJ}👧`;
    expect(withoutJoiners(`${family} ${WITH}`)).toBe(`${family} ${PLAIN}`);
  });

  it('a long line with nothing to find in it is gone through at once', () => {
    const began = performance.now();
    const odd = finder(['अब कख', PLAIN], ['क ख ग'])!;
    for (const line of [ZWJ.repeat(50_000), `अ${ZWJ}`.repeat(50_000), `क${' '.repeat(50_000)}`, 'क '.repeat(50_000)])
      expect(markAll(line, odd)).toBeNull();
    expect(performance.now() - began).toBeLessThan(1000);
  });
});

describe('in the open note', () => {
  const schema = getSchema(noteSchema());
  const state = (text: string) => EditorState.create({ schema, doc: schema.nodeFromJSON(doc(text)) });
  const hits = (text: string, word: string) => {
    const s = state(text);
    return findIn(s.doc, [word], false).map((h) => s.doc.textBetween(h.from, h.to));
  };

  it('the word is lit whole, whichever way it was typed', () => {
    const text = `${PLAIN}, ${WITH} और ${APART}।`;
    for (const word of [PLAIN, WITH, APART]) expect(hits(text, word)).toEqual([PLAIN, WITH, APART]);
  });

  it('replacing a part of a word takes only that part', () => {
    const s = state(`एक ${WITH} है`);
    const after = s.apply(replaceHits(s, findIn(s.doc, ['षेत्र'], false), 'मा')!);
    expect(after.doc.textContent).toBe(`एक क्${ZWJ}मा है`);
    // Of a family of three only the one that was looked for.
    const family = state(`👨${ZWJ}👩${ZWJ}👧`);
    expect(findIn(family.doc, ['👩'], false)).toEqual([{ from: 4, to: 6 }]);
  });
});

describe('a library of an earlier version', () => {
  const ROWS = [
    'SELECT * FROM notes ORDER BY id',
    'SELECT noteId, at, title, hex(doc) AS doc, why FROM versions ORDER BY noteId, at',
    'SELECT * FROM legacy ORDER BY kind, oldId',
    'SELECT id, kind, name, mime, size, width, height, words, data, createdAt FROM files ORDER BY id',
    'SELECT * FROM note_files ORDER BY noteId, fileId',
  ];
  const rows = (db: DatabaseSync) => JSON.stringify(ROWS.map((sql) => db.prepare(sql).all()));

  for (const version of [2, 4])
    it(`${version} keeps every note, version, old record and old word, behind a safety copy that opens`, () => {
      const folder = path.join(dir, `v${version}`);
      mkdirSync(folder);
      const old = new DatabaseSync(path.join(folder, 'library.db'));
      migrate(old, undefined, version);
      const text = `यह ${WITH} है`;
      const picture = 'a'.repeat(32);
      old.exec(`INSERT INTO notebooks (id, name, position, createdAt, updatedAt) VALUES ('inbox', 'Inbox', 0, 1, 1);
        INSERT INTO files (id, kind, mime, size, words, createdAt) VALUES ('${picture}', 'picture', 'image/png', 3, '  ¢ पुराने ${APART} शब्द ', 7);`);
      const add = old.prepare(
        `INSERT INTO notes (id, notebookId, title, doc, text, createdAt, updatedAt, trashedAt, rev) VALUES (?, 'inbox', ?, ?, ?, 1, 2, ?, 5)`,
      );
      for (const [id, trashed] of [
        ['n1', null],
        ['n2', 9],
      ] as const) {
        add.run(id, `${WITH} ${id}`, JSON.stringify(doc(text)), text, trashed);
        old.prepare('INSERT INTO find (noteId, title, body, extra) VALUES (?, ?, ?, ?)').run(id, `${WITH} ${id}`, text, `\n  ¢ पुराने ${APART} शब्द `); // prettier-ignore
        old.prepare('INSERT INTO note_files VALUES (?, ?)').run(id, picture);
        old.prepare('INSERT INTO versions VALUES (?, 1, ?, ?, ?)').run(id, WITH, Uint8Array.of(1, 2, 3), 'edit');
        old.prepare("INSERT INTO legacy (kind, oldId, newId, record, broughtAt, rev) VALUES ('note', ?, ?, ?, 3, 5)").run(id, id, `{"${WITH}":1}`); // prettier-ignore
      }
      const before = rows(old);
      old.close();

      const lib = new Library(folder);
      expect(rows(lib.db)).toBe(before);
      expect(lib.db.prepare('PRAGMA user_version').get()).toEqual({ user_version: MIGRATIONS.length });
      expect(lib.list({ query: PLAIN }).notes.map((n) => [n.id, seen(n.found!.text)])).toEqual([['n1', `यह ⟨${WITH}⟩ है`]]); // prettier-ignore
      expect(lib.list({ query: 'पुराने' }).notes[0]!.found!.in).toBe('picture');
      lib.close();

      const [name, ...more] = readdirSync(path.join(folder, 'backups'));
      expect(name).toMatch(new RegExp(`^before-update-${version}-\\d+\\.db$`));
      expect(more).toEqual([]);
      const file = path.join(folder, 'backups', name!);
      expect(copyIsSound(file)).toBe(true);
      const copy = openCopy(file);
      expect(copy.prepare('PRAGMA user_version').get()).toEqual({ user_version: version });
      expect(rows(copy)).toBe(before);
      copy.close();
    });
});
