/* The words in pictures: what is kept of what was read, which pictures wait, and that reading them changes no
   note. The reader itself is stood in for here; `test/app/slides.mjs` uses the real one. Every word is made up. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Library } from '../src/main/library/library';
import { migrate, MIGRATIONS } from '../src/main/library/schema';
import { Reading, type Computer, type Reader, type Times } from '../src/main/ocr/reading';
import type { Answer, Ask } from '../src/main/ocr/talk';
import type { NoteDoc } from '../src/shared/doc/types';
import { cleanWords } from '../src/shared/ocr/clean';

let dir: string;
let lib: Library;
let t = Date.parse('2026-12-22T09:00:00');
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'words-'));
  lib = new Library(dir, { now: () => (t += 1000) });
});
afterEach(() => {
  lib.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const picture = (ids: string[]): NoteDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: ids.map((id) => ({ type: 'picture', attrs: { id } })) }],
});
let made = 0;
/** A picture file of its own, 1280 by 720 unless said otherwise. */
function file(more: Partial<{ height: number; kind: string; mime: string; words: string }> = {}): string {
  made += 1;
  return lib.addFile(Uint8Array.from(Buffer.from(`picture ${made}`)), {
    kind: more.kind ?? 'picture',
    mime: more.mime ?? 'image/png',
    width: 1280,
    height: more.height ?? 720,
    ...(more.words ? { words: more.words } : {}),
  }).id;
}
const note = (title: string, ...ids: string[]) => lib.createNote({ title, doc: picture(ids) });
/** Everything of the notes that reading a picture must leave as it was. */
const notesAsTheyAre = () =>
  JSON.stringify([
    lib.db.prepare('SELECT id, title, doc, text, rev, updatedAt, has FROM notes ORDER BY id').all(),
    lib.db.prepare('SELECT noteId, at FROM versions').all(),
  ]);
const found = (query: string) => lib.list({ query }).notes.map((n) => `${n.title} ${n.found?.in}`);

describe('what is kept of the words read', () => {
  it('takes away the signs that bullets turn into, and empty lines', () => {
    const read = '« Equality\n\n* Freedom\n¢ Against\no समानता\n० स्वतंत्रता\n०. Gram Sabha\n०" Reservation\n•\n  \n';
    expect(cleanWords(read, 80)).toBe('Equality\nFreedom\nAgainst\nसमानता\nस्वतंत्रता\nGram Sabha\nReservation');
  });

  it('keeps every Hindi word, number and sign that begins a line', () => {
    const read = '०७ अनुच्छेद\n०१/०४ से\nऑफिस\nओम\nन Amendment\nऽ और\norder of the day\n*4 marks';
    expect(cleanWords(read, 80)).toBe(read);
  });

  it('gives the words in NFC, and nothing of a picture it is not sure of', () => {
    // क़ written as one sign is made of two in NFC, as the search compares it.
    expect(cleanWords('\u0958लम', 80)).toBe('\u0915\u093cलम');
    expect(cleanWords('smudge of letters', 39)).toBe('');
    expect(cleanWords('smudge of letters', NaN)).toBe('');
    expect(cleanWords('clear enough', 40)).toBe('clear enough');
  });
});

describe('which pictures wait', () => {
  it('the newest first, of notes not in the trash, high enough to hold a line, and pictures only', () => {
    const [old, low, filed, drawn, binned, loose, fresh] = [
      file(),
      file({ height: 60 }),
      file({ kind: 'document' }),
      file({ mime: 'image/svg+xml' }),
      file(),
      file(),
      file(),
    ];
    note('A', old, low, filed, drawn);
    note('B', fresh);
    lib.trash([note('C', binned).id]);
    expect(lib.pictureCounts()).toEqual({ read: 0, waiting: 2 });
    expect(lib.pictureToRead()).toBe(fresh);
    expect(lib.pictureToRead([old, binned, loose])).toBe(old);
    expect(lib.pictureToRead([binned, loose, low, filed, drawn])).toBeNull();
    lib.keepRead(fresh, 'seen');
    expect(lib.pictureToRead()).toBe(old);
    expect(lib.pictureCounts()).toEqual({ read: 1, waiting: 1 });
  });

  it('is given up after three readings that failed, with no words', () => {
    const id = file();
    note('A', id);
    lib.readFailed(id);
    lib.readFailed(id);
    expect(lib.pictureToRead()).toBe(id);
    lib.readFailed(id);
    expect(lib.pictureToRead()).toBeNull();
    expect(lib.pictureFacts(id)).toMatchObject({ words: '' });
    expect(lib.pictureFacts(id)!.readAt).not.toBeNull();
  });
});

describe('words that come in', () => {
  it('are found by the search, in every note with that picture, and change no note', () => {
    const id = file();
    note('A', id);
    note('B', id);
    note('C', file());
    const before = notesAsTheyAre();
    lib.db.exec('DELETE FROM outbox');
    lib.keepRead(id, 'Panchayati Raj\nग्राम सभा\n०७ अनुच्छेद');
    expect(found('panchayati').sort()).toEqual(['A picture', 'B picture']);
    for (const word of ['raj', 'ग्राम', 'सभा', '०७', 'अनुच्छेद']) expect(found(word)).toHaveLength(2);
    expect(notesAsTheyAre()).toBe(before);
    expect(lib.db.prepare("SELECT count(*) AS n FROM outbox WHERE kind = 'note'").get()).toMatchObject({ n: 2 });
  });

  it('typed by the owner are kept, and no reading writes over them', () => {
    const id = file();
    note('A', id);
    const before = notesAsTheyAre();
    lib.savePictureWords(id, 'corrected \u0958लम');
    lib.keepRead(id, 'read later');
    lib.readFailed(id);
    // Nor what the old Aven had read, when its notes are brought in again.
    lib.addFile(Uint8Array.from(Buffer.from(`picture ${made}`)), { kind: 'picture', mime: 'image/png', words: 'old' });
    expect(lib.pictureFacts(id)!.words).toBe('corrected \u0915\u093cलम');
    expect(found('corrected')).toEqual(['A picture']);
    expect(found('\u0958लम')).toEqual(['A picture']);
    expect(found('later')).toEqual([]);
    expect(notesAsTheyAre()).toBe(before);
    // Typed away altogether, they stay away.
    lib.savePictureWords(id, '');
    expect(found('corrected')).toEqual([]);
    expect(lib.pictureToRead()).toBeNull();
  });

  it('are not waited for until they lie on the disk; words the owner types, and notes, are', () => {
    // As the library stands when each write ends: 1 does not wait for the disk, 2 does.
    const waits: number[] = [];
    const exec = lib.db.exec.bind(lib.db);
    const now = () => (lib.db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous;
    lib.db.exec = (sql) => {
      if (sql === 'COMMIT' || sql === 'ROLLBACK') waits.push(now());
      exec(sql);
    };
    const [id, other] = [file(), file()];
    note('A', id, other);
    waits.length = 0;
    lib.keepRead(id, 'read');
    lib.readFailed(other);
    lib.savePictureWords(id, 'typed');
    note('B', id);
    expect(waits).toEqual([1, 1, 2, 2]);
    // One that fails leaves nothing light behind it.
    exec('DROP TABLE outbox');
    expect(() => lib.keepRead(other, 'read')).toThrow();
    expect(now()).toBe(2);
    expect(lib.pictureFacts(other)!.words).toBe('');
  });

  it('typed by the owner are kept whole, however long', () => {
    const id = file();
    note('A', id);
    const long = `${'क्षेत्र ज्ञान 😀 '.repeat(9000)}lastword`;
    lib.savePictureWords(id, long);
    expect(lib.pictureFacts(id)!.words).toBe(long.normalize('NFC'));
    expect(found('lastword')).toEqual(['A picture']);
  });

  it('that cannot be written whole are not written at all', () => {
    const id = file();
    const content = Uint8Array.from(Buffer.from(`picture ${made}`));
    note('A', id);
    lib.db.exec('DROP TABLE outbox');
    expect(() => lib.addFile(content, { kind: 'picture', mime: 'image/png', words: 'from the old Aven' })).toThrow();
    expect(lib.db.prepare('SELECT words, readAt FROM files').get()).toEqual({ words: '', readAt: null });
  });

  it('read by the old Aven count as read, also when they come to a picture that gave none', () => {
    const id = file({ words: 'the old words' });
    note('A', id);
    expect(lib.pictureToRead()).toBeNull();
    expect(lib.pictureCounts()).toEqual({ read: 1, waiting: 0 });
    const bare = file();
    const content = Uint8Array.from(Buffer.from(`picture ${made}`));
    note('B', bare);
    lib.keepRead(bare, '');
    lib.addFile(content, { kind: 'picture', mime: 'image/png', words: 'came late' });
    expect(found('late')).toEqual(['B picture']);
  });

  it('are taken over when mending, the newer ones and never older ones', () => {
    const id = file();
    note('A', id);
    const row = () => lib.db.prepare('SELECT * FROM files WHERE id = ?').get(id) as Record<string, string | number>;
    const unread = row();
    lib.keepRead(id, 'first reading');
    lib.adoptRow('files', unread);
    expect(lib.pictureFacts(id)!.words).toBe('first reading');
    lib.adoptRow('files', { ...row(), words: 'typed in the other file', fixedAt: t });
    expect(lib.pictureFacts(id)!.words).toBe('typed in the other file');
    lib.adoptRow('files', { ...unread, words: 'typed longer ago', readAt: 1, fixedAt: 1 });
    expect(lib.pictureFacts(id)!.words).toBe('typed in the other file');
  });
});

it('words of a damaged library from before they had a time are taken over, and never read over', () => {
  // As such a file gives its rows: no `readAt`, `tries` or `fixedAt`.
  const old = (id: string, words: string) => ({
    id,
    kind: 'picture',
    name: '',
    mime: 'image/png',
    size: 9,
    width: 1280,
    height: 720,
    seconds: null,
    words,
    data: null,
    createdAt: 100,
  });
  const [here, only] = [file(), 'b'.repeat(32)];
  note('A', here);
  note('B', only);
  lib.adoptRow('files', old(here, 'पुराने शब्द'));
  lib.adoptRow('files', old(only, 'old words'));
  // The search knows them at once, in notes that did not change too.
  expect(found('पुराने')).toEqual(['A picture']);
  expect(found('old')).toEqual(['B picture']);
  for (const id of [here, only]) lib.keepRead(id, 'read anew');
  expect(lib.pictureFacts(here)).toMatchObject({ words: 'पुराने शब्द', readAt: 100 });
  expect(lib.pictureFacts(only)).toMatchObject({ words: 'old words', readAt: 100 });
  // One without words waits as any other.
  const bare = 'c'.repeat(32);
  note('C', bare);
  lib.adoptRow('files', old(bare, ''));
  expect(lib.pictureToRead()).toBe(bare);
});

it('a library of the version before keeps every word the old Aven had read', () => {
  const at = path.join(dir, 'before.db');
  const db = new DatabaseSync(at);
  migrate(db, undefined, 3);
  db.exec(`INSERT INTO files (id, kind, mime, size, words, createdAt) VALUES
    ('a', 'picture', 'image/png', 1, '  ¢ old words, as they were  ' || char(10) || 'दूसरी पंक्ति', 100),
    ('b', 'picture', 'image/png', 1, '', 200)`);
  migrate(db);
  expect(db.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: MIGRATIONS.length });
  expect(db.prepare('SELECT id, words, readAt, tries, fixedAt FROM files ORDER BY id').all()).toEqual([
    { id: 'a', words: '  ¢ old words, as they were  \nदूसरी पंक्ति', readAt: 100, tries: 0, fixedAt: null },
    { id: 'b', words: '', readAt: null, tries: 0, fixedAt: null },
  ]);
  db.close();
});

/** A computer and a reader that do as the test says. */
function standIn() {
  const state = { idle: 0, battery: false, started: 0, ended: 0, asked: [] as Ask[], small: null as Uint8Array | null };
  let answer: (a: Answer) => void = () => undefined;
  let gone: () => void = () => undefined;
  const reader = (): Reader => ({
    send: (ask) => void state.asked.push(ask),
    hear: (a, g) => {
      answer = a;
      gone = g;
    },
    end: () => void (state.ended += 1),
  });
  const computer: Computer = {
    start: () => {
      state.started += 1;
      return reader();
    },
    idle: () => state.idle,
    onBattery: () => state.battery,
    smaller: () => Promise.resolve(state.small),
  };
  return { state, computer, say: (a: Answer) => answer(a), die: () => gone() };
}
const soon = (ms = 40) => new Promise((done) => setTimeout(done, ms));

describe('when a picture is read', () => {
  let reading: Reading;
  let world: ReturnType<typeof standIn>;
  let trouble: unknown[];
  const start = (times: Partial<Times> = {}) => {
    world = standIn();
    trouble = [];
    reading = new Reading(
      () => lib,
      world.computer,
      (e) => trouble.push(e),
      { look: 10, rest: 60_000, again: 60_000, ...times },
    );
  };
  afterEach(() => reading.stop());
  const asked = () => world.state.asked.map((a) => a.id);
  /** The reader says it has read the picture it was asked about last. */
  const done = (text = 'read', sure = 90) => world.say({ id: world.state.asked.at(-1)!.id, text, sure });

  it('waits until the computer is left alone and is not on battery, and takes one at a time', async () => {
    const [a, b] = [file(), file()];
    note('A', a, b);
    start();
    await soon();
    world.state.idle = 19;
    await soon();
    world.state.idle = 20;
    world.state.battery = true;
    await soon();
    expect(world.state.started).toBe(0);
    world.state.battery = false;
    await soon();
    world.say({ ready: true });
    await soon();
    expect(asked()).toEqual([b]);
    done('« first');
    await soon();
    expect(asked()).toEqual([b, a]);
    expect(lib.pictureFacts(b)!.words).toBe('first');
    // Somebody is at the computer again: the one being read ends, and no other is begun.
    world.state.idle = 0;
    done();
    await soon();
    expect(lib.pictureCounts()).toEqual({ read: 2, waiting: 0 });
    expect(world.state.started).toBe(1);
  });

  it('reads one that was just put into a note at once, and one that is asked for', async () => {
    const [waits, pasted] = [file(), file()];
    note('A', waits);
    start();
    reading.added(pasted);
    await soon();
    expect(world.state.started).toBe(0); // it stands in no note yet
    note('B', pasted);
    reading.poke();
    await soon();
    world.say({ ready: true });
    await soon();
    expect(asked()).toEqual([pasted]);
    done();
    await soon();
    const answer = reading.read(waits);
    await soon();
    done('asked for');
    expect(await answer).toEqual({ words: 'asked for' });
    expect(await reading.read(waits)).toEqual({ words: 'asked for' });
  });

  it('reads nothing by itself when that is off, but still what is asked for', async () => {
    const id = file();
    note('A', id);
    lib.saveSetting('pictures', { read: false });
    start();
    world.state.idle = 100;
    reading.added(id);
    await soon();
    expect(world.state.started).toBe(0);
    const answer = reading.read(id);
    world.say({ ready: true });
    await soon();
    done('on a press');
    expect(await answer).toEqual({ words: 'on a press' });
  });

  it('gives a picture three tries, and counts none when the reader never started', async () => {
    const id = file();
    note('A', id);
    start({ start: 20, answer: 20 });
    world.state.idle = 100;
    await soon(100); // no "ready" ever comes
    expect(world.state.started).toBe(1);
    expect(lib.db.prepare('SELECT tries, readAt FROM files').get()).toEqual({ tries: 0, readAt: null });
    reading.stop();

    start();
    world.state.idle = 100;
    await soon();
    world.say({ ready: true });
    await soon();
    world.say({ id, failed: true });
    await soon();
    world.die(); // the reader falls over with it
    await soon();
    world.say({ ready: true });
    await soon();
    world.say({ id, failed: true });
    await soon();
    expect(lib.db.prepare('SELECT tries, words FROM files').get()).toEqual({ tries: 3, words: '' });
    expect(lib.pictureToRead()).toBeNull();
    expect(trouble).toEqual([]);
  });

  it('hands over a picture of more than 25 million dots only once it is made smaller', async () => {
    const id = file();
    note('A', id);
    lib.db.prepare('UPDATE files SET width = 8000, height = 4000').run();
    start();
    world.state.small = Uint8Array.of(1, 2, 3);
    world.state.idle = 100;
    await soon();
    world.say({ ready: true });
    await soon();
    expect(world.state.asked).toEqual([expect.objectContaining({ id, bytes: Uint8Array.of(1, 2, 3) })]);
  });

  it('counts nothing against a picture whose words cannot be written, and says so', async () => {
    const id = file();
    note('A', id);
    start();
    world.state.idle = 100;
    await soon();
    world.say({ ready: true });
    await soon();
    lib.db.exec('DROP TABLE outbox'); // as a full disk: the write fails part way
    done('cannot be kept');
    await soon();
    expect(trouble).toHaveLength(1);
    expect(lib.db.prepare('SELECT words, tries, readAt FROM files').get()).toEqual({
      words: '',
      tries: 0,
      readAt: null,
    });
    expect(asked()).toEqual([id]); // and it is not tried again at once
  });

  it('counts nothing against a picture when Aven is closed while it is being read', async () => {
    const id = file();
    note('A', id);
    start();
    world.state.idle = 100;
    await soon();
    world.say({ ready: true });
    await soon();
    expect(asked()).toEqual([id]);
    reading.stop();
    world.die();
    expect(lib.db.prepare('SELECT tries, readAt FROM files').get()).toEqual({ tries: 0, readAt: null });
  });

  it('ends the reader when there has been no work for a while', async () => {
    const id = file();
    note('A', id);
    start({ rest: 30 });
    world.state.idle = 100;
    await soon();
    world.say({ ready: true });
    await soon();
    done();
    await soon(100);
    expect(world.state.ended).toBe(1);
  });
});
