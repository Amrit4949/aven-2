/* A recording on its way: the part files, what stays of them after a stop, and that taking a recording out of a note
   leaves the text with it in the history. The bytes here stand for sound; nothing listens. */

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { open, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Library } from '../src/main/library/library';
import { Voice } from '../src/main/voice/voice';
import type { NoteDoc } from '../src/shared/doc/types';

// The disk itself, but for a file that a test says is held by another program.
vi.mock('node:fs/promises', async (real) => {
  const fs = await real<typeof import('node:fs/promises')>();
  return { ...fs, stat: vi.fn(fs.stat), rm: vi.fn(fs.rm) };
});
const held = () => Promise.reject(Object.assign(new Error('held'), { code: 'EPERM' }));

let dir: string;
let library: Library;
let awake: number;
let voice: Voice;
const make = () =>
  new Voice(dir, {
    library: () => library,
    shut: () => false,
    stayAwake: () => {
      awake += 1;
      return () => (awake -= 1);
    },
  });
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aven-voice-'));
  library = new Library(path.join(dir, 'Library'));
  awake = 0;
  voice = make();
});
afterEach(() => {
  library.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const parts = () => (existsSync(path.join(dir, 'Recording')) ? readdirSync(path.join(dir, 'Recording')).sort() : []);
const started = async () => {
  const begun = await voice.begin('note-1', 'inbox', 'Recording, 1 Jan, 10:00');
  if (!begun.ok) throw new Error(begun.why);
  return begun.id;
};
const sound = (n: number) => new Uint8Array(4000).fill(n);

describe('a recording', () => {
  it('is on the disk piece by piece, and the computer is kept awake until it ends', async () => {
    expect(voice.listening).toBe(false);
    const id = await started();
    expect(voice.listening).toBe(true);
    expect(awake).toBe(1);
    expect(parts()).toEqual([`${id}.json`, `${id}.webm`]);
    // Pieces sent one upon another stand in the order they were sent.
    const sent = [voice.add(id, sound(1)), voice.add(id, sound(2)), voice.add(id, sound(3))];
    expect(await Promise.all(sent)).toEqual(['ok', 'ok', 'ok']);
    expect(readFileSync(path.join(dir, 'Recording', `${id}.webm`))).toEqual(Buffer.concat([sound(1), sound(2), sound(3)])); // prettier-ignore
    expect(await voice.begin('note-2', 'inbox', 'x')).toEqual({ ok: false, why: 'busy' });
    await voice.end(id, 3);
    expect(voice.listening).toBe(false);
    expect(awake).toBe(0);
    expect(await voice.add(id, sound(4))).toBe('failed');
  });

  it('is asked onto the disk itself with every piece, before the piece is answered', async () => {
    const id = await started();
    const probe = await open(path.join(dir, 'probe'), 'w');
    const sync = vi.spyOn(Object.getPrototypeOf(probe) as typeof probe, 'sync');
    await probe.close();
    for (const n of [1, 2, 3]) {
      expect(await voice.add(id, sound(n))).toBe('ok');
      expect(sync).toHaveBeenCalledTimes(n);
    }
    sync.mockRestore();
    await voice.end(id);
  });

  it('goes into the library, and only the part files go once it stands in its note', async () => {
    const id = await started();
    await voice.add(id, sound(7));
    await voice.end(id, 2.5);
    const kept = await voice.keep(id);
    if (!kept.ok) throw new Error(kept.why);
    const { fileId, noteId, name } = kept.recording;
    expect([noteId, name]).toEqual(['note-1', 'Recording, 1 Jan, 10:00']);
    expect(library.filesInfo([fileId])).toEqual([{ id: fileId, name, mime: 'audio/webm', size: 4000, seconds: 2.5 }]);
    // Kept a second time, as after a stop in the middle: the same file, and nothing twice.
    expect(await voice.keep(id)).toEqual(kept);
    expect(parts()).toHaveLength(2);
    await voice.done(id);
    expect(parts()).toEqual([]);
    expect(readFileSync(library.fileOf(fileId)!.path)).toEqual(Buffer.from(sound(7)));
  });

  it('that was not finished is found again, with its note; one with no sound yet is let go', async () => {
    const id = await started();
    await voice.add(id, sound(5));
    // Aven is gone without an end: a new one finds it.
    const next = make();
    expect((await next.left()).map((r) => [r.id, r.noteId, r.name])).toEqual([
      [id, 'note-1', 'Recording, 1 Jan, 10:00'],
    ]);
    // While it is being made it is not one of those.
    expect(await voice.left()).toEqual([]);
    await voice.end(id);
    writeFileSync(path.join(dir, 'Recording', '00000000-0000-4000-8000-000000000001.json'), '{}');
    expect((await next.left()).map((r) => r.id)).toEqual([id]);
    expect(parts()).toHaveLength(2);
  });

  it('whose note cannot be read any more is kept in a note of its own', async () => {
    const id = await started();
    await voice.add(id, sound(6));
    await voice.end(id);
    writeFileSync(path.join(dir, 'Recording', `${id}.json`), '{"noteId":');
    const [left] = await voice.left();
    expect([left?.notebookId, left?.name]).toEqual(['inbox', 'Recording']);
    // The same note each time it is asked, or a second try would make a second note with it.
    const kept = await voice.keep(id);
    expect(kept.ok && kept.recording.noteId).toBe(left?.noteId);
    expect(await voice.keep(id)).toEqual(kept);
  });

  it('that cannot be looked at for a moment is never taken for an empty one', async () => {
    const id = await started();
    await voice.add(id, sound(8));
    await voice.end(id);
    vi.mocked(stat).mockImplementationOnce(held);
    expect(await voice.left()).toEqual([]);
    expect(parts()).toEqual([`${id}.json`, `${id}.webm`]);
    expect((await voice.left()).map((r) => r.id)).toEqual([id]);
  });

  it('that was killed while its facts were written leaves nothing behind for ever', async () => {
    const id = await started();
    await voice.add(id, sound(4));
    // Killed: a half-written file beside the whole one, and one of a recording that never began.
    writeFileSync(path.join(dir, 'Recording', `${id}.json.part`), '{"noteId":');
    writeFileSync(path.join(dir, 'Recording', '00000000-0000-4000-8000-000000000002.json.part'), '{');
    const next = make();
    expect((await next.left()).map((r) => [r.id, r.noteId])).toEqual([[id, 'note-1']]);
    await voice.end(id);
    expect(parts()).toEqual([`${id}.json`, `${id}.webm`]);
    await next.done(id);
    expect(parts()).toEqual([]);
  });

  it('whose sound cannot be removed yet keeps the note of where it belongs', async () => {
    const id = await started();
    await voice.add(id, sound(9));
    await voice.end(id);
    vi.mocked(rm).mockImplementationOnce(held);
    await voice.done(id);
    expect((await voice.left()).map((r) => [r.id, r.noteId])).toEqual([[id, 'note-1']]);
    await voice.done(id);
    expect(parts()).toEqual([]);
  });

  it('with nothing in it is not kept, and a name that is not one of its own is refused', async () => {
    const id = await started();
    await voice.end(id);
    expect(await voice.keep(id)).toEqual({ ok: false, why: 'empty' });
    expect(parts()).toEqual([]);
    await expect(voice.done('../Library/library.db')).rejects.toThrow('Not allowed');
    await expect(voice.keep('../x')).rejects.toThrow('Not allowed');
  });
});

describe('a recording taken out of a note', () => {
  const chip = (id: string) => ({ type: 'recording', attrs: { id, name: 'Class' } });
  const doc = (...ids: string[]): NoteDoc => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'words' }, ...ids.map(chip)] }],
  });
  it('leaves the text with it in the history, however soon', () => {
    const note = library.createNote({ doc: doc('a', 'b') });
    const first = library.saveNote(note.id, { doc: doc('a') }, note.rev);
    expect(library.versions(note.id).map((v) => v.why)).toEqual(['before a recording was taken out']);
    // A rename or a new word takes none out.
    library.saveNote(note.id, { doc: doc('a') }, first.rev);
    expect(library.versions(note.id)).toHaveLength(1);
    const [version] = library.versions(note.id);
    expect(library.readVersion(note.id, version!.at)).toEqual(doc('a', 'b'));
  });
});
