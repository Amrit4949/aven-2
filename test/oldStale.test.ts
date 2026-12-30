/* An old library that is behind the one brought in before: its copy in Google Drive, an export file, or a folder put
   back from a copy, after the old Aven was removed. Older text never goes over newer, and what the copy lacks takes
   nothing away here. */
import { describe, expect, it } from 'vitest';
import { textDoc } from '../src/shared/doc/types';
import { id, oldNote, png, START, type Shape } from './fixtures/old';
import { backups, bring, everything, legacy, lib, nodes, stroke } from './fixtures/oldRun';

const now = START + 50_000;
const recording = { id: id(8), mime: 'audio/webm', duration: 3, size: 5, createdAt: START, name: 'Class' };
/** The old Aven's own folder, on the last day. */
const last = (): Shape => ({
  notes: [
    oldNote(1, { title: 'One', body: 'the newest text', updatedAt: now }),
    oldNote(2, { title: 'Two', body: 'with a class', recordings: [recording], updatedAt: now }),
    oldNote(3, { title: 'Three', body: `![](attachments/${id(70)}.svg)`, updatedAt: now }),
  ],
  tasks: [{ id: 't1', text: 'Read', done: true, doneAt: now }],
  meta: { scratchpads: [{ id: 'p', title: 'P', text: 'the newest pad' }] },
  files: [
    { id: id(8), kind: 'audio', mime: 'audio/webm', bytes: png(8) },
    { id: id(70), kind: 'drawing', width: 100, height: 80, strokes: [stroke] },
    { id: `ink:${id(1)}`, kind: 'pageInk', noteId: id(1), width: 760, height: 900, strokes: [stroke], updatedAt: now },
  ],
});
/** What its copy holds: one note from a week before, no recordings, the drawing as a picture. */
const copy = (): Shape => ({
  notes: [
    oldNote(1, { title: 'One', body: 'a text of last week', updatedAt: START + 9000 }),
    oldNote(2, { title: 'Two', body: 'with a class', updatedAt: now }),
    oldNote(3, { title: 'Three', body: `![](attachments/${id(70)}.svg)`, updatedAt: now }),
    oldNote(4, { title: 'Four', body: 'only in the copy' }),
  ],
  tasks: [{ id: 't1', text: 'Read', done: false }],
  meta: { scratchpads: [{ id: 'p', title: 'P', text: 'an older pad' }] },
  files: [
    { id: id(70), mime: 'image/svg+xml', bytes: png(70) },
    { id: `ink:${id(1)}`, kind: 'pageInk', noteId: id(1), width: 760, height: 900, strokes: [], updatedAt: START },
  ],
});
const stand = () =>
  JSON.stringify([
    lib.db.prepare('SELECT id, title, doc, updatedAt, rev FROM notes WHERE id <> ? ORDER BY id').all(id(4)),
    lib.tasks(),
    lib.settings().scratchPads,
    lib.waitingInk(false),
  ]);

describe.each(['drive', 'file'] as const)('a copy (%s) brought in after the old folder', (from) => {
  it('changes no note, task, pad, drawing or pen mark, and adds only what was not here', async () => {
    await bring(last());
    const before = stand();
    const r = await bring(copy(), { from });
    expect(stand()).toBe(before);
    expect(nodes(lib.readNote(id(2)).doc, 'recording')).toHaveLength(1);
    expect(r.notes).toMatchObject({ added: 1, renewed: 0, beside: 0, here: 3 });
    expect(lib.readNote(id(4)).title).toBe('Four');
  });
  it('keeps the older text in History, and once more adds nothing, not even a safety copy', async () => {
    await bring(last());
    await bring(copy(), { from });
    const texts = lib.versions(id(1)).map((v) => nodes(lib.readVersion(id(1), v.at), 'text')[0]?.text);
    expect(texts).toContain('a text of last week');
    expect(legacy('note', id(1))).toHaveLength(2);
    const [before, copies] = [everything(), backups().length];
    await bring(copy(), { from });
    expect(everything()).toBe(before);
    expect(backups()).toHaveLength(copies);
  });
  it('makes no second note of one that was changed here', async () => {
    await bring(last());
    lib.saveNote(id(1), { doc: textDoc('mine') }, 1);
    const r = await bring(copy(), { from });
    expect(r.notes).toMatchObject({ beside: 0, renewed: 0 });
    expect(lib.readNote(id(1)).firstLine).toBe('mine');
    expect(lib.list().total).toBe(4);
  });
});

describe('the old folder itself, put back from an older copy', () => {
  it('an older text does not go over the newer one, and a later one still comes', async () => {
    await bring(last());
    const older = { ...last(), notes: [oldNote(1, { title: 'One', body: 'a text of last week' })], files: [] };
    const r = await bring(older);
    expect(r.notes).toMatchObject({ here: 1, renewed: 0, beside: 0 });
    expect(r.look).toContainEqual({ noteId: id(1), why: 'older' });
    expect(lib.readNote(id(1))).toMatchObject({ firstLine: 'the newest text', updatedAt: now });
    // The same words as the older one, written later: they are what the old Aven shows now.
    const later = [oldNote(1, { title: 'One', body: 'a text of last week', updatedAt: now + 5 })];
    expect((await bring({ ...older, notes: later })).notes).toMatchObject({ renewed: 1, beside: 0 });
    expect(lib.readNote(id(1))).toMatchObject({ firstLine: 'a text of last week', updatedAt: now + 5 });
  });
});

describe('the trash of the old Aven, since the first time', () => {
  it('a note put into it stays here; one taken out of it is told, as it lies in the trash here', async () => {
    const at = (one: boolean, two: boolean, updatedAt: number): Shape => ({
      notes: [
        oldNote(1, { title: 'One', body: 'words', deleted: one, updatedAt }),
        oldNote(2, { title: 'Two', body: 'words', deleted: two, updatedAt }),
      ],
    });
    await bring(at(false, true, START));
    const r = await bring(at(true, false, START + 9));
    expect(r.notes).toMatchObject({ here: 2, added: 0 });
    expect(lib.readNote(id(1)).trashedAt).toBeNull();
    expect(lib.readNote(id(2)).trashedAt).not.toBeNull();
    expect(r.look).toEqual([{ noteId: id(2), why: 'trashed' }]);
    // Put into the trash here by the person: nothing of that is told when only a tag is new there.
    lib.trash([id(1)]);
    expect((await bring(at(true, false, START + 10))).look).toEqual([]);
  });
});
