/* "Bring in again" while the person has put things in order here: where a note stands, which tags it has and
   what the tags are called is decided here, and an old record never takes that back. */
import { describe, expect, it } from 'vitest';
import type { OldRecord } from '../src/main/old/types';
import { id, oldNote } from './fixtures/old';
import { bring, lib } from './fixtures/oldRun';

const notebooks = [
  { id: 'nb-polity', name: 'Polity' },
  { id: 'nb-ethics', name: 'Ethics' },
];
const note = (n: number, more: OldRecord = {}) =>
  oldNote(n, { title: `Note ${n}`, body: 'first words', notebookId: 'nb-polity', tags: ['polity', 'revise'], ...more });
const later = { body: 'other words, written in the old Aven since', updatedAt: Date.UTC(2026, 11, 20) };
const paths = () => lib.tags().map((t) => t.path);
const tagsOf = (n: number) => lib.readNote(id(n)).tags;
const beside = (n: number) => lib.list({}).notes.find((x) => x.title === `Note ${n} (from the old Aven)`)!;
const write = (n: number) => {
  const now = lib.readNote(id(n));
  lib.saveNote(id(n), { title: now.title, doc: { ...now.doc, content: [...now.doc.content].reverse() } }, now.rev);
  lib.saveNote(id(n), { page: { paper: 'ruled' } }, lib.readNote(id(n)).rev);
};

describe('bringing in again, after things were put in order here', () => {
  it('a tag taken off a note here stays off it, and one put on it there since comes', async () => {
    await bring({ notebooks, notes: [note(1), note(2)] });
    lib.removeTag(id(1), 'revise');
    await bring({ notebooks, notes: [note(1, { ...later, tags: ['polity', 'revise', 'new'] }), note(2)] });
    expect(lib.list({ query: 'since' }).notes.map((n) => n.id)).toEqual([id(1)]);
    expect(tagsOf(1)).toEqual(['new', 'polity']);
    expect(tagsOf(2)).toEqual(['polity', 'revise']);
  });
  it('a tag put on in the old Aven comes also when no word was changed there', async () => {
    await bring({ notebooks, notes: [note(1)] });
    lib.removeTag(id(1), 'revise');
    await bring({ notebooks, notes: [note(1, { tags: ['polity', 'revise', 'new'] })] });
    expect(tagsOf(1)).toEqual(['new', 'polity']);
    await bring({ notebooks, notes: [note(1, { ...later, tags: ['polity', 'revise', 'new'] })] });
    expect(tagsOf(1)).toEqual(['new', 'polity']);
  });
  it('a renamed tag does not come back: not on changed notes, not with new ones, not inside it', async () => {
    await bring({ notebooks, notes: [note(1), note(2)] });
    lib.renameTag('polity', 'gs2');
    lib.renameTag('gs2', 'gs2/polity');
    await bring({
      notebooks,
      notes: [note(1, later), note(2), note(3), note(4, { tags: ['polity/courts'] })],
    });
    expect(paths()).toEqual(['gs2/polity', 'gs2/polity/courts', 'revise']);
    expect(tagsOf(1)).toEqual(['gs2/polity', 'revise']);
    expect(tagsOf(3)).toEqual(['gs2/polity', 'revise']);
    expect(tagsOf(4)).toEqual(['gs2/polity/courts']);
  });
  it('a deleted tag does not come back, unless the person made it again or took the deletion back', async () => {
    await bring({ notebooks, notes: [note(1)] });
    const change = lib.removeTagEverywhere('revise');
    await bring({ notebooks, notes: [note(1, later), note(2)] });
    expect(paths()).toEqual(['polity']);
    expect([tagsOf(1), tagsOf(2)]).toEqual([['polity'], ['polity']]);
    lib.undoTags(change);
    expect(tagsOf(1)).toEqual(['polity', 'revise']);
    await bring({ notebooks, notes: [note(3)] });
    expect(tagsOf(3)).toEqual(['polity', 'revise']);
    lib.removeTagEverywhere('polity');
    lib.addTag(lib.createNote().id, 'polity');
    await bring({ notebooks, notes: [note(4)] });
    expect(tagsOf(4)).toEqual(['polity', 'revise']);
  });
  it('a renaming that was taken back is forgotten', async () => {
    await bring({ notebooks, notes: [note(1)] });
    lib.undoTags(lib.renameTag('polity', 'gs2'));
    await bring({ notebooks, notes: [note(1, later), note(2)] });
    expect(paths()).toEqual(['polity', 'revise']);
    expect(tagsOf(2)).toEqual(['polity', 'revise']);
  });
  it('names that lead into themselves or round in a circle come to an end', async () => {
    await bring({ notebooks, notes: [note(1, { tags: ['a', 'a/b'] })] });
    lib.renameTag('a', 'a/b');
    lib.renameTag('a/b', 'c');
    lib.renameTag('c', 'a');
    await bring({ notebooks, notes: [note(2, { tags: ['a', 'a/x', 'c/y'] })] });
    expect(tagsOf(2)).toEqual(['a', 'a/x', 'a/y']);
  });
  it('a note moved, trashed or unpinned here stays so, with the new words in it', async () => {
    const notes = [1, 2, 3].map((n) => note(n, { pinned: true }));
    await bring({ notebooks, notes });
    lib.move([id(1)], 'nb-ethics');
    lib.trash([id(2)]);
    lib.pin([id(1), id(3)], false);
    lib.removeNotebook('nb-polity');
    const r = await bring({ notebooks, notes: [1, 2, 3].map((n) => note(n, { ...later, pinned: true })) });
    expect(r.notes).toMatchObject({ renewed: 3, beside: 0 });
    expect(lib.readNote(id(1))).toMatchObject({ notebookId: 'nb-ethics', pinnedAt: null, trashedAt: null });
    expect(lib.readNote(id(2)).trashedAt).not.toBeNull();
    expect(lib.readNote(id(3))).toMatchObject({ notebookId: 'inbox', pinnedAt: null });
    expect(lib.notebooks().map((b) => b.name)).toEqual(['Inbox', 'Ethics']);
  });
  it('if both sides wrote in it, the old one stands beside it: in the same notebook, with the same tags', async () => {
    await bring({ notebooks, notes: [note(1)] });
    lib.move([id(1)], 'nb-ethics');
    lib.removeTag(id(1), 'revise');
    lib.addTag(id(1), 'mine');
    write(1);
    const mine = lib.readNote(id(1));
    const r = await bring({ notebooks, notes: [note(1, { ...later, tags: ['polity', 'revise', 'new'] })] });
    expect(r.notes).toMatchObject({ renewed: 0, beside: 1 });
    expect(lib.readNote(id(1))).toEqual(mine);
    expect(beside(1)).toMatchObject({ notebookId: 'nb-ethics', tags: ['mine', 'new', 'polity'] });
  });
});
