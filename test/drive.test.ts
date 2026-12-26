/* The writer of the Drive copy, on a plain folder in scratch. All words and names are made up. */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RealDisk } from '../src/main/drive/disk';
import { makeFolder } from '../src/main/drive/folder';
import type { Note } from '../src/main/library/library';
import { doc, failing, Kit, para, rowsOf, shakyDisk } from './fixtures/copyKit';
import { fill } from './fixtures/study';

let kit: Kit;
beforeEach(() => {
  kit = new Kit();
});
afterEach(() => {
  expect(kit.oldFolderIsSame()).toBe(true);
  kit.close();
});
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const picture = (id: string) => ({ type: 'picture', attrs: { id, caption: 'Two arms' } });
const save = (note: { id: string }, change: object) => kit.lib.saveNote(note.id, change, kit.lib.readNote(note.id).rev);
const exact = (id: string) => JSON.parse(kit.read(`_aven/notes/${id}.json`)) as Record<string, never>;
const md = () => kit.readable();

describe('what is written', () => {
  it('each note in the folder of its notebook, with its picture, and exactly as it is', async () => {
    const book = kit.lib.saveNotebook({ name: 'Polity' }).id;
    const file = kit.lib.addFile(PNG, { kind: 'picture', name: 'x', mime: 'image/png', words: 'राज्य सभा' }).id;
    const paper = kit.lib.addFile(Uint8Array.of(1), {
      kind: 'document',
      name: 'Syllabus.DOCX',
      mime: 'application/x',
    }).id;
    const note = kit.lib.createNote({ title: 'Money Bill', notebookId: book, tags: ['polity/bills'], doc: doc('Article 110', para('', picture(file)), { type: 'drawing', attrs: { height: 300, ink: [] } }) }); // prettier-ignore
    kit.lib.saveComment(note.id, { quote: '110', text: 'not 109' });
    const binned = kit.lib.createNote({ title: 'Old', doc: doc(para('x', picture(paper))) });
    kit.lib.trash([binned.id]);
    const before = rowsOf(kit.lib);

    expect(await kit.start()).toBe('new');
    expect(await kit.copy()).toMatchObject({ doing: 'copied', missing: 0 });
    expect(kit.failures).toEqual([]);
    expect([...kit.files().keys()]).toEqual(
      [
        'Polity/Money Bill.md',
        'Read me first.txt',
        `_aven/files/${file}.png`,
        `_aven/files/${paper}.docx`,
        `_aven/files/drawing-${note.id}-1.svg`,
        `_aven/notes/${note.id}.json`,
        `_aven/notes/${binned.id}.json`,
        '_aven/places.json',
      ].sort(),
    );
    const text = kit.read('Polity/Money Bill.md');
    expect(text).toContain('# Money Bill\n\nNotebook: Polity  \nTags: polity/bills');
    expect(text).toContain(`![Two arms](../_aven/files/${file}.png)`);
    expect(text).toContain(`![Drawing](../_aven/files/drawing-${note.id}-1.svg)`);
    expect(text).toContain('“110”: not 109');
    expect(readFileSync(path.join(kit.root, `_aven/files/${file}.png`))).toEqual(Buffer.from(PNG));

    // Every column, the text of the note to the letter, tags, comments and the rows of its files.
    for (const id of [note.id, binned.id]) {
      const { note: columns, doc: text, tags, comments, files } = exact(id) as Record<string, unknown>;
      const row = { ...kit.lib.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) };
      expect({ ...(columns as object), doc: JSON.stringify(text) }).toEqual(row);
      expect(tags).toEqual(kit.lib.readNote(id).tags);
      expect(comments).toHaveLength(id === note.id ? 1 : 0);
      expect(files).toHaveLength(1);
    }
    expect(JSON.parse(kit.read('_aven/about.json'))).toMatchObject({ app: 'Aven', format: 1, libraryId: kit.lib.libraryId(), computer: 'test' }); // prettier-ignore
    expect(kit.lib.outbox()).toEqual([]);
    expect(rowsOf(kit.lib)).toBe(before);
  });

  it('the places hold everything but the two settings of this computer', async () => {
    fill(kit.lib);
    kit.lib.saveSetting('folds', { a: { b: true } });
    kit.lib.saveSetting('ai', { on: true });
    kit.lib.saveSetting('drive', { on: true, folder: kit.root });
    await kit.start();
    await kit.copy();
    const places = JSON.parse(kit.read('_aven/places.json')) as Record<string, unknown[]> & { settings: object };
    for (const table of ['spaces', 'notebooks', 'tags', 'tasks', 'searches'])
      expect(places[table]).toHaveLength((kit.lib.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n); // prettier-ignore
    expect(places.settings).toMatchObject({ folds: { a: { b: true } }, libraryId: kit.lib.libraryId() });
    expect(places.settings).not.toHaveProperty('ai');
    expect(places.settings).not.toHaveProperty('drive');
    // Nor do they give the copy anything to do.
    kit.lib.saveSetting('drive', { on: true, folder: kit.root, x: 1 });
    expect(kit.lib.outbox()).toEqual([]);
  });

  it('a second round writes nothing, and one changed note writes only itself', async () => {
    fill(kit.lib);
    await kit.start();
    await kit.copy();
    const before = kit.files();
    expect((await kit.copy()).wrote).toBe(0);
    const [note] = kit.lib.list({ query: 'Integrity' }).notes;
    save(note!, { doc: doc('new words') });
    expect((await kit.copy()).wrote).toBe(3); // the exact note, the readable one, and about.json
    const changed = [...kit.files()].filter(([p, hash]) => before.get(p) !== hash).map(([p]) => p);
    expect(changed).toEqual(['Ethics/Integrity and probity.md', `_aven/notes/${note!.id}.json`]);
  });

  it('what is written while a round goes on is not forgotten', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('one') });
    kit.lib.createNote({ title: 'B', doc: doc('one') });
    await kit.start();
    let once = true;
    const disk = shakyDisk((call, [file]) => {
      if (!once || call !== 'rename' || !String(file).includes(`${a.id}.json`)) return;
      once = false;
      save(a, { doc: doc('two') });
    });
    await kit.copy({ disk });
    expect(kit.lib.outbox().map((r) => r.id)).toEqual([a.id]);
    await kit.copy();
    expect(kit.read('Inbox/A.md')).toContain('two');
    expect(kit.lib.outbox()).toEqual([]);
  });

  it('a picture that is gone or damaged in the library keeps nothing else back', async () => {
    const ids = [1, 2].map((n) => kit.lib.addFile(Uint8Array.of(n, n), { kind: 'picture', mime: 'image/png' }).id);
    kit.lib.createNote({ title: 'A', doc: doc(para('words', picture(ids[0]!), picture(ids[1]!))) });
    rmSync(kit.lib.fileOf(ids[0]!)!.path);
    writeFileSync(kit.lib.fileOf(ids[1]!)!.path, 'x');
    await kit.start();
    expect(await kit.copy()).toMatchObject({ doing: 'copied', missing: 2 });
    expect(kit.read('Inbox/A.md')).toContain('words');
    expect([...kit.files().keys()].filter((p) => p.startsWith('_aven/files'))).toEqual([]);
  });

  it('once a week the safety copy of the day', async () => {
    kit.lib.createNote({ title: 'A' });
    await kit.start();
    await kit.copy();
    expect(existsSync(path.join(kit.root, '_aven/library-copy.db'))).toBe(false);
    await kit.lib.backupNow();
    await kit.copy();
    const first = kit.files().get('_aven/library-copy.db');
    expect(first).toBeTruthy();
    for (const [days, same] of [
      [3, true],
      [5, false],
    ] as const) {
      kit.time += days * 86_400_000;
      kit.lib.createNote({ title: `after ${days}` });
      await kit.lib.backupNow();
      await kit.copy();
      expect(kit.files().get('_aven/library-copy.db') === first).toBe(same);
    }
    expect(kit.trash()).toEqual([]);
  });
});

describe('names in the folder', () => {
  const add = (title: string, notebookId?: string): Note => kit.lib.createNote({ title, notebookId, doc: doc(title) });

  it('two that look the same get two files', async () => {
    for (const title of ['Money Bill', 'money bill', 'क्\u200dषेत्र', 'क्षेत्र', '\u00e9tat', 'e\u0301tat', 'CON', 'a.', 'a'])
      add(title);
    await kit.start();
    await kit.copy();
    expect(md().sort()).toEqual(
      ['Money Bill', 'money bill (2)', 'क्\u200dषेत्र', 'क्षेत्र (2)', 'état', 'état (2)', '_CON', 'a', 'a (2)'].map((n) => `Inbox/${n}.md`).sort(), // prettier-ignore
    );
  });

  it('a renamed note: the new file, and the old one in the trash there', async () => {
    const a = add('Money Bill');
    const b = kit.lib.createNote({ title: 'B', doc: doc(para('see ', { type: 'noteLink', attrs: { id: a.id, title: 'Money Bill' } })) }); // prettier-ignore
    await kit.start();
    await kit.copy();
    expect(kit.read('Inbox/B.md')).toContain('[Money Bill](<../Inbox/Money Bill.md>)');
    const old = kit.read('Inbox/Money Bill.md');
    // Twice before the writer ran.
    save(a, { title: 'Ordinary Bill' });
    save(a, { title: 'Finance Bill' });
    await kit.copy();
    expect(md()).toEqual(['Inbox/B.md', 'Inbox/Finance Bill.md']);
    expect(kit.trash()).toEqual(['Money Bill.md']);
    expect(kit.read('_aven/trash/2026-12-22/Money Bill.md')).toBe(old);
    // The note that links to it leads there again, and has not changed here.
    expect(kit.read('Inbox/B.md')).toContain('(<../Inbox/Finance Bill.md>)');
    expect(kit.lib.readNote(b.id).rev).toBe(b.rev);
    // The name that went is free, and a second one of it in the trash gets a number.
    save(add('Money Bill'), { title: 'Third' });
    add('Money Bill');
    await kit.copy();
    save({ id: kit.lib.list({ query: '"Money Bill"' }).notes[0]!.id }, { title: 'Fourth' });
    await kit.copy();
    expect(kit.trash()).toEqual(['Money Bill (2).md', 'Money Bill.md']);
  });

  it('only the capitals or a joiner change: one file, never two and never none', async () => {
    const a = add('money bill');
    const h = add('क्षेत्र');
    await kit.start();
    await kit.copy();
    save(a, { title: 'Money Bill' });
    save(h, { title: 'क्\u200dषेत्र' });
    await kit.copy();
    expect(md().sort()).toEqual(['Inbox/Money Bill.md', 'Inbox/क्\u200dषेत्र.md'].sort());
    expect(kit.trash()).toHaveLength(2);
  });

  it('into the trash and back, and into another notebook', async () => {
    const book = kit.lib.saveNotebook({ name: 'Polity' }).id;
    const a = add('A');
    await kit.start();
    await kit.copy();
    kit.lib.trash([a.id]);
    await kit.copy();
    expect(md()).toEqual([]);
    expect(kit.trash()).toEqual(['A.md']);
    // The exact note stays with its mark, so that a bringing back gives the trash too.
    expect(exact(a.id).note).toMatchObject({ trashedAt: expect.any(Number) as number });
    kit.lib.restore([a.id]);
    kit.lib.move([a.id], book);
    await kit.copy();
    expect(md()).toEqual(['Polity/A.md']);
    expect(kit.lib.outbox()).toEqual([]);
  });

  it('a renamed notebook takes its notes along, and its empty folder goes to the trash there', async () => {
    const one = kit.lib.saveNotebook({ name: 'Polity' }).id;
    kit.lib.saveNotebook({ name: 'POLITY' });
    kit.lib.saveNotebook({ name: '_aven' });
    add('A', one);
    add('B', one);
    await kit.start();
    await kit.copy();
    expect(kit.lib.allCopied('folder').map((r) => r.path).sort()).toEqual(['Inbox', 'POLITY (2)', 'Polity', '_aven (2)']); // prettier-ignore
    kit.lib.saveNotebook({ id: one, name: 'Constitution' });
    await kit.copy();
    expect(md()).toEqual(['Constitution/A.md', 'Constitution/B.md']);
    expect(existsSync(path.join(kit.root, 'Polity'))).toBe(false);
    // Only written another way: the folder keeps its name.
    kit.lib.saveNotebook({ id: one, name: 'CONSTITUTION' });
    expect((await kit.copy()).wrote).toBeGreaterThan(0);
    expect(md()).toEqual(['Constitution/A.md', 'Constitution/B.md']);
    expect(kit.read('Constitution/A.md')).toContain('Notebook: CONSTITUTION');
    kit.lib.removeNotebook(one);
    await kit.copy();
    expect(md()).toEqual(['Inbox/A.md', 'Inbox/B.md']);
    expect(kit.lib.allCopied('old', 'old-folder', 'going')).toEqual([]);
  });
});

describe('files that are not as Aven left them', () => {
  it('changed by someone else: it goes to the trash there, and is told once', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('mine') });
    await kit.start();
    await kit.copy();
    kit.write('Inbox/A.md', 'theirs');
    kit.write(`_aven/notes/${a.id}.json`, 'theirs too');
    kit.write('_aven/places.json', 'and these');
    const note = kit.lib.readNote(a.id);
    // Nothing is read from it, and nothing written while the note is as it was.
    await kit.copy();
    expect(kit.read('Inbox/A.md')).toBe('theirs');
    expect(kit.lib.readNote(a.id)).toEqual(note);
    save(a, { doc: doc('mine again') });
    kit.lib.saveNotebook({ name: 'x' });
    await kit.copy();
    expect(kit.read('Inbox/A.md')).toContain('mine again');
    expect(kit.trash()).toEqual(['A.md', `${a.id}.json`, 'places.json'].sort());
    expect(kit.read('_aven/trash/2026-12-22/A.md')).toBe('theirs');
    expect(
      kit.lib
        .allCopied('theirs')
        .map((r) => [r.path, r.id])
        .sort(),
    ).toEqual(
      ['Inbox/A.md', `_aven/notes/${a.id}.json`, '_aven/places.json'].map((p) => [p, `_aven/trash/2026-12-22/${path.posix.basename(p)}`]).sort(), // prettier-ignore
    );
    expect(exact(a.id).doc).toEqual(doc('mine again'));
  });

  it('a file Aven did not write is neither written over nor moved', async () => {
    await kit.start();
    mkdirSync(path.join(kit.root, 'Inbox'));
    kit.write('Inbox/a.MD', 'someone wrote this');
    kit.write('Polity', 'a file where a folder is to be');
    kit.lib.createNote({ title: 'A', doc: doc('mine') });
    kit.lib.createNote({ title: 'P', notebookId: kit.lib.saveNotebook({ name: 'Polity' }).id });
    await kit.copy();
    expect(md().sort()).toEqual(['Inbox/A (2).md', 'Polity (2)/P.md']);
    expect(kit.read('Inbox/a.MD')).toBe('someone wrote this');
    expect(kit.read('Polity')).toBe('a file where a folder is to be');
    expect(kit.trash()).toEqual([]);
  });

  it('a renamed note whose old file was changed by someone: that one is kept too', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('mine') });
    await kit.start();
    await kit.copy();
    kit.write('Inbox/A.md', 'theirs');
    save(a, { title: 'B' });
    await kit.copy();
    expect(md()).toEqual(['Inbox/B.md']);
    expect(kit.read('_aven/trash/2026-12-22/A.md')).toBe('theirs');
    expect(kit.lib.allCopied('theirs')).toHaveLength(1);
  });

  it('one that was deleted there comes again with the next change', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('mine') });
    await kit.start();
    await kit.copy();
    rmSync(path.join(kit.root, 'Inbox'), { recursive: true });
    save(a, { doc: doc('more') });
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(md()).toEqual(['Inbox/A.md']);
  });

  for (const code of ['UNKNOWN', 'EIO', 'EBUSY'])
    it(`one that cannot be read now (${code}) is neither written over nor moved: it waits`, async () => {
      const a = kit.lib.createNote({ title: 'A', doc: doc('mine') });
      const b = kit.lib.createNote({ title: 'B', doc: doc('mine') });
      await kit.start();
      await kit.copy();
      kit.write('Inbox/A.md', 'theirs, and only in the cloud');
      save(a, { doc: doc('new') });
      save(b, { doc: doc('new') });
      const disk = shakyDisk((call, [file]) => {
        if (call === 'hash' && String(file).endsWith('A.md')) throw failing(code);
      });
      expect(await kit.copy({ disk })).toMatchObject({ doing: 'held' });
      expect(kit.read('Inbox/A.md')).toBe('theirs, and only in the cloud');
      expect(kit.read('Inbox/B.md')).toContain('new');
      expect(kit.trash()).toEqual([]);
      expect(kit.lib.outbox().map((r) => r.id)).toEqual([a.id]);
      // Renamed meanwhile: the old one still waits in its place.
      save(a, { title: 'C' });
      expect(await kit.copy({ disk })).toMatchObject({ doing: 'held' });
      expect(md()).toEqual(['Inbox/A.md', 'Inbox/B.md', 'Inbox/C.md']);
      expect(await kit.copy()).toMatchObject({ doing: 'copied' });
      expect(md()).toEqual(['Inbox/B.md', 'Inbox/C.md']);
      expect(kit.read('_aven/trash/2026-12-22/A.md')).toBe('theirs, and only in the cloud');
    });

  it('one that never answers is given up, and nothing else is asked of that disk meanwhile', async () => {
    const real = new RealDisk(40);
    await kit.start();
    let free: () => void = () => undefined;
    const inTime = (real as unknown as { inTime: (w: () => Promise<unknown>) => Promise<unknown> }).inTime.bind(real);
    const stuck = inTime(() => new Promise<void>((done) => (free = done)));
    await expect(stuck).rejects.toThrow('does not answer');
    await expect(real.facts(kit.root)).rejects.toThrow('still does not answer');
    free();
    await new Promise((done) => {
      setTimeout(done, 5);
    });
    expect(await real.facts(kit.root)).toMatchObject({ folder: true });
  });

  it('after mending from an older safety copy the files that are the same are known again', async () => {
    kit.lib.createNote({ title: 'A', doc: doc('mine') });
    await kit.start();
    await kit.copy();
    kit.lib.db.exec("DELETE FROM copied WHERE kind <> 'folder'");
    kit.lib.db.exec("INSERT INTO outbox SELECT 'note', id, 5 FROM notes");
    await kit.copy();
    expect(md()).toEqual(['Inbox/A.md']);
    expect(kit.trash()).toEqual([]);
  });
});

describe('a disk that does not do as it is told', () => {
  it('a held file is tried again after a moment, and else in the next round', async () => {
    kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.start();
    let left = 2;
    const busy = shakyDisk((call, [, to]) => {
      if (call === 'rename' && String(to).endsWith('A.md') && left-- > 0) throw failing('EBUSY');
    });
    expect(await kit.copy({ disk: busy })).toMatchObject({ doing: 'copied' });
    expect(md()).toEqual(['Inbox/A.md']);
    const b = kit.lib.createNote({ title: 'B', doc: doc('x') });
    kit.lib.createNote({ title: 'C', doc: doc('x') });
    const held = shakyDisk((call, [, to]) => {
      if (call === 'rename' && String(to).endsWith('B.md')) throw failing('EPERM');
    });
    expect(await kit.copy({ disk: held })).toMatchObject({ doing: 'held' });
    expect(md()).toEqual(['Inbox/A.md', 'Inbox/C.md']);
    expect(kit.lib.outbox().map((r) => r.id)).toEqual([b.id]);
    await kit.copy();
    expect(md()).toEqual(['Inbox/A.md', 'Inbox/B.md', 'Inbox/C.md']);
  });

  it('a full disk ends the round, takes its half file away, and loses nothing', async () => {
    for (const title of ['A', 'B']) kit.lib.createNote({ title, doc: doc('x') });
    await kit.start();
    const full = shakyDisk((call, [file]) => {
      if (call !== 'write' || !String(file).includes('B.md')) return;
      writeFileSync(String(file), 'hal');
      throw failing('ENOSPC');
    });
    expect(await kit.copy({ disk: full })).toMatchObject({ doing: 'full' });
    expect([...kit.files().keys()].filter((p) => p.includes('.part'))).toEqual([]);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(md()).toEqual(['Inbox/A.md', 'Inbox/B.md']);
    expect(kit.trash()).toEqual([]);
  });

  it('a fault in one note keeps no other back, and is told', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('x') });
    kit.lib.createNote({ title: 'B', doc: doc('x') });
    kit.lib.db.prepare("UPDATE notes SET doc = '{' WHERE id = ?").run(a.id);
    await kit.start();
    expect(await kit.copy()).toMatchObject({ doing: 'trouble' });
    expect(md()).toEqual(['Inbox/B.md']);
    expect(kit.failures).toHaveLength(1);
    expect(kit.lib.outbox().map((r) => r.id)).toEqual([a.id]);
  });
});

describe('on this computer', () => {
  it('the longest path there can be, in English and in Hindi, into the trash too', async () => {
    const parent = path.join(kit.dir, 'p'.repeat(Math.max(1, 118 - kit.dir.length)));
    mkdirSync(parent);
    const { how, root } = await makeFolder(kit.lib, new RealDisk(), parent, 'test', kit.now());
    expect(how).toBe('new');
    const book = kit.lib.saveNotebook({ name: 'Indian Polity and Governance '.repeat(9) }).id;
    const notes = ['Consider the following statements ', 'राष्ट्रपति और मंत्रिपरिषद '].map((t) => kit.lib.createNote({ title: t.repeat(9), notebookId: book, doc: doc(t) })); // prettier-ignore
    const at = { ...kit, root } as unknown as Kit;
    expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'copied' });
    const paths = kit.lib.allCopied('md').map((r) => path.join(root, r.path));
    expect(paths).toHaveLength(2);
    for (const p of paths) {
      expect(p.length).toBeLessThan(230);
      expect(existsSync(p)).toBe(true);
    }
    kit.lib.trash(notes.map((n) => n.id));
    expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'copied' });
    expect(kit.lib.allCopied('md', 'old')).toEqual([]);
    expect(kit.failures).toEqual([]);
  });

  // Only Windows lets a program keep a file from all others.
  it.runIf(process.platform === 'win32')('a file held open by another program waits, and is not hurt', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('one') });
    const b = kit.lib.createNote({ title: 'B', doc: doc('one') });
    await kit.start();
    await kit.copy();
    for (const share of ['None', 'Read']) {
      const words = `held with ${share}`;
      save(a, { doc: doc(words) });
      save(b, { doc: doc(words) });
      const before = kit.read('Inbox/A.md');
      const file = path.join(kit.root, 'Inbox', 'A.md');
      const holder = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${file}', 'Open', 'Read', '${share}'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`]); // prettier-ignore
      await new Promise((done) => holder.stdout.once('data', done));
      expect(await kit.copy()).toMatchObject({ doing: 'held' });
      expect(kit.read('Inbox/B.md')).toContain(words);
      expect(kit.lib.outbox().map((r) => r.id)).toEqual([a.id]);
      const gone = new Promise((done) => holder.once('exit', done));
      holder.stdin.end('\n');
      await gone;
      expect(kit.read('Inbox/A.md')).toBe(before);
      expect(await kit.copy()).toMatchObject({ doing: 'copied' });
      expect(kit.read('Inbox/A.md')).toContain(words);
      expect([...kit.files().keys()].filter((p) => p.includes('.part'))).toEqual([]);
      expect(kit.trash()).toEqual([]);
    }
  });
});

describe('the folder', () => {
  const gone = () => path.join(kit.dir, 'taken out');

  it('is not there: nothing is written and nothing made; back again, all goes on', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.start();
    await kit.copy();
    renameSync(kit.parent, gone());
    save(a, { doc: doc('y') });
    expect(await kit.copy()).toEqual({ doing: 'waiting', wrote: 0, missing: 0 });
    expect(existsSync(kit.parent)).toBe(false);
    mkdirSync(kit.parent);
    expect(await kit.copy()).toMatchObject({ doing: 'waiting' });
    expect(existsSync(kit.root)).toBe(false);
    rmSync(kit.parent, { recursive: true });
    renameSync(gone(), kit.parent);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.read('Inbox/A.md')).toContain('y');
  });

  it('goes in the middle of a round: it is never made anew in the wrong place', async () => {
    for (let i = 0; i < 4; i += 1) kit.lib.createNote({ title: `N${i}`, doc: doc('x') });
    await kit.start();
    let writes = 0;
    const disk = shakyDisk((call) => {
      writes += Number(call === 'write');
      if (writes === 5 && existsSync(kit.parent)) renameSync(kit.parent, gone());
    });
    expect(await kit.copy({ disk })).toMatchObject({ doing: 'waiting' });
    expect(existsSync(kit.parent)).toBe(false);
    renameSync(gone(), kit.parent);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(md()).toHaveLength(4);
    expect([...kit.files().keys()].filter((p) => p.includes('.part'))).toEqual([]);
  });

  it('of another library, or with no word of whose it is: not one byte', async () => {
    kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.start();
    const about = kit.read('_aven/about.json');
    for (const text of [about.replace(kit.lib.libraryId(), 'another'), '{', null]) {
      if (text === null) rmSync(path.join(kit.root, '_aven/about.json'));
      else kit.write('_aven/about.json', text);
      const before = kit.files();
      expect(await kit.copy()).toEqual({ doing: 'other', wrote: 0, missing: 0 });
      expect(kit.files()).toEqual(before);
    }
  });

  it('is made only where one asks for it, and never in the folder of the old Aven', async () => {
    const make = (parent: string) => makeFolder(kit.lib, new RealDisk(), parent, 'test').then((m) => m.how);
    await expect(make(path.join(kit.dir, 'not there'))).rejects.toThrow('ENOENT');
    expect(await make(path.join(kit.parent, 'Aven Notes'))).toBe('old');
    expect(await make(path.join(kit.parent, 'Aven Notes', 'notes'))).toBe('old');
    expect(await make(path.join(kit.parent, 'x'.repeat(200)))).toBe('long');
    expect(await make(kit.parent)).toBe('new');
    expect(await make(kit.parent)).toBe('ours');
    const other = new Kit();
    expect((await makeFolder(other.lib, new RealDisk(), kit.parent, 'test')).how).toBe('other');
    other.close();
  });
});
