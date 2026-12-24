/* When one thing goes wrong, the next must not go wrong because of it, and words kept aside come back. */
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Keeper } from '../src/main/keeper/keeper';
import { Library } from '../src/main/library/library';
import { textDoc } from '../src/shared/doc/types';

let dir: string;
let t: number;
const now = () => t;
const open: { close: () => void }[] = [];
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'safe-'));
  t = Date.parse('2026-12-21T09:00:00');
});
afterEach(() => {
  for (const o of open.splice(0)) {
    try {
      o.close();
    } catch {
      /* closed already */
    }
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const profile = () => path.join(dir, 'p');
const inLibrary = (...parts: string[]) => path.join(profile(), 'Library', ...parts);
const library = () => {
  const lib = new Library(inLibrary(), { now });
  open.push(lib);
  return lib;
};
const keeper = () => {
  const k = new Keeper(profile(), now);
  open.push(k);
  return k;
};
const textOf = (lib: Library, id: string) => (lib.has(id) ? lib.readNote(id).firstLine : null);

describe('when something else fails first', () => {
  it('the library is closed also when the look folder cannot be removed, and Aven starts', () => {
    const k = keeper();
    k.state();
    const lib = k.use();
    const stuck = vi.spyOn(Keeper.prototype, 'closeLook').mockImplementation(() => {
      throw Object.assign(new Error('held'), { code: 'EPERM' });
    });
    try {
      k.close();
      expect(() => lib.list()).toThrow('not open');
      expect(existsSync(inLibrary('open'))).toBe(false);
      expect(keeper().state()).toMatchObject({ ok: true });
    } finally {
      stuck.mockRestore();
    }
  });

  it('a change that could not be taken back never swallows the next save', () => {
    const lib = library();
    const note = lib.createNote({ title: 'A' });
    const exec = lib.db.exec.bind(lib.db);
    lib.db.exec = (sql) => {
      if (sql === 'COMMIT' || sql === 'ROLLBACK') throw Object.assign(new Error('disk I/O error'), { errcode: 10 });
      exec(sql);
    };
    expect(() => lib.saveNote(note.id, { title: 'B' }, note.rev)).toThrow('disk I/O error');
    lib.db.exec = exec;
    expect(lib.saveNote(note.id, { title: 'C' }, note.rev)).toMatchObject({ ok: true });
    const other = new DatabaseSync(inLibrary('library.db'), { readOnly: true });
    open.push(other);
    expect(other.prepare('SELECT title FROM notes').get()).toEqual({ title: 'C' });
  });

  it('a new note that was not answered can be made again', () => {
    const lib = library();
    const read = vi.spyOn(Library.prototype, 'readNote').mockImplementationOnce(() => {
      throw Object.assign(new Error('locked'), { errcode: 5 });
    });
    expect(() => lib.createNote({ id: 'a', title: 'A' })).toThrow('locked');
    read.mockRestore();
    expect(lib.createNote({ id: 'a', title: 'A' }).title).toBe('A');
  });

  it('a task or a setting is written whole or not at all', () => {
    const lib = library();
    lib.db.exec('ALTER TABLE outbox RENAME TO away');
    expect(() => lib.addTask('Revise')).toThrow();
    expect(() => lib.saveSetting('scratchPad', 'x')).toThrow();
    expect(() => lib.saveNotebook({ name: 'Polity' })).toThrow();
    expect(() => lib.saveSpace({ name: 'GS' })).toThrow();
    lib.db.exec('ALTER TABLE away RENAME TO outbox');
    expect([lib.tasks(), lib.settings(), lib.spaces()]).toEqual([[], {}, []]);
    expect(lib.notebooks()).toHaveLength(1);
  });

  it('a picture that was cut off is put right when it is added again', () => {
    const lib = library();
    const bytes = randomBytes(5000);
    const { id } = lib.addFile(bytes, { kind: 'picture', mime: 'image/png' });
    writeFileSync(lib.filePath(id, 'image/png'), bytes.subarray(0, 100));
    lib.addFile(bytes, { kind: 'picture', mime: 'image/png' });
    expect(readFileSync(lib.filePath(id, 'image/png')).equals(bytes)).toBe(true);
  });

  it('a safety copy that fails leaves nothing behind that takes room', async () => {
    const lib = library();
    lib.createNote({ title: 'A' });
    mkdirSync(inLibrary('backups', 'library-2026-12-21.db'));
    writeFileSync(inLibrary('backups', 'library-2026-12-21.db', 'in-the-way'), '');
    await expect(lib.backupNow()).rejects.toThrow();
    expect(readdirSync(inLibrary('backups'))).toEqual(['library-2026-12-21.db']);
  });
});

describe('words kept aside', () => {
  it('come back as a new note beside the old one, once', () => {
    const k = keeper();
    k.state();
    const lib = k.use();
    lib.createNote({ id: 'a', title: 'Monsoon', doc: textDoc('as saved') });
    k.rescue.keep('a', 'inbox', { doc: textDoc('as saved, and more') });
    k.rescue.keep('b', 'no-such-notebook', { doc: textDoc('a new note never written') });
    k.close();
    const next = keeper();
    expect(next.state()).toMatchObject({ ok: true, back: 2, waiting: 0 });
    const titles = next
      .use()
      .list()
      .notes.map((n) => n.title)
      .sort();
    expect(titles).toEqual(['Monsoon', 'Monsoon (rescued)', 'a new note never written (rescued)']);
    expect(textOf(next.use(), 'a')).toBe('as saved');
    expect(readdirSync(inLibrary('rescue', 'done'))).toHaveLength(2);
    next.close();
    expect(keeper().state()).toMatchObject({ ok: true, back: 0 });
  });

  it('that cannot be put away never make a save look failed', () => {
    const k = keeper();
    k.state();
    k.use().createNote({ id: 'a', title: 'A' });
    k.rescue.keep('a', 'inbox', { title: 'A' });
    writeFileSync(inLibrary('rescue', 'done'), 'a file where the folder should be');
    expect(() => k.rescue.wrote('saveNote', ['a'], { ok: true })).not.toThrow();
  });

  it('of two runs all come back, not only the newest', () => {
    let k = keeper();
    k.state();
    k.use().createNote({ id: 'a', title: 'Monsoon', doc: textDoc('as saved') });
    k.rescue.keep('a', 'inbox', { doc: textDoc('typed in the first run') });
    k.close();
    t += 1000;
    k = keeper();
    // The first run's words could not become a note at the second start.
    const full = vi.spyOn(Library.prototype, 'createNote').mockImplementationOnce(() => {
      throw Object.assign(new Error('full'), { errcode: 13 });
    });
    expect(k.state()).toMatchObject({ ok: true, back: 0, waiting: 1 });
    full.mockRestore();
    k.rescue.keep('a', 'inbox', { doc: textDoc('typed in the second run') });
    k.close();
    t += 1000;
    k = keeper();
    expect(k.state()).toMatchObject({ ok: true, back: 2, waiting: 0 });
    const texts = k.use().list().notes;
    expect(texts.map((n) => n.firstLine).sort()).toEqual([
      'as saved',
      'typed in the first run',
      'typed in the second run',
    ]);
  });

  it('kept twice in one run come back once, with the newest words', () => {
    const k = keeper();
    k.state();
    k.rescue.keep('b', 'inbox', { doc: textDoc('some') });
    t += 1000;
    k.rescue.keep('b', 'inbox', { doc: textDoc('some more') });
    k.close();
    const next = keeper();
    expect(next.state()).toMatchObject({ ok: true, back: 1, waiting: 0 });
    expect(next.use().list().notes[0]?.firstLine).toBe('some more');
  });

  it('whose file cannot be put away make one note, not one more at every start', () => {
    const k = keeper();
    k.state();
    k.rescue.keep('b', 'inbox', { doc: textDoc('words') });
    writeFileSync(inLibrary('rescue', 'done'), 'a file where the folder should be');
    k.close();
    const backs = [1, 2, 3].map(() => {
      const next = keeper();
      const state = next.state();
      expect(next.use().list().total).toBe(1);
      next.close();
      return state.ok && state.back;
    });
    expect(backs).toEqual([1, 0, 0]);
  });

  it('do not come back when they were saved after all', () => {
    const k = keeper();
    k.state();
    k.use().createNote({ id: 'a', title: 'A', doc: textDoc('saved in the end') });
    k.rescue.keep('a', 'inbox', { doc: textDoc('saved in the end') });
    k.close();
    expect(keeper().state()).toMatchObject({ ok: true, back: 0 });
  });

  it('are never written under a name that is not an id', () => {
    const k = keeper();
    k.state();
    expect(() => k.rescue.keep('../x', 'inbox', {})).toThrow('Not allowed');
  });
});
