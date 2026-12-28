/* What an AI app must not be able to do to a note without the owner being able to take it back, and what "Undo" must
   not do: found by the review of phase 13b, steps 1 to 5. */

import { rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DocNode } from '../src/shared/doc/types';
import { makeKit, noteRow, p, t, type Kit } from './fixtures/agentKit';

let kit: Kit;
beforeEach(() => {
  kit = makeKit();
});
afterEach(() => {
  expect(kit.failures).toEqual([]);
  kit.close();
});

const refused = async (work: Promise<unknown>) =>
  work.then(
    () => 'done',
    (e: Error) => e.message,
  );
const make = (...content: DocNode[]) => kit.lib.createNote({ title: 'Made up', doc: { type: 'doc', content } }).id;
const revOf = (note: string) => kit.lib.readNote(note).rev;
const words = (note: string) => {
  const of = (n: DocNode): string =>
    n.text ?? (n.type === 'horizontalRule' ? '***' : (n.content ?? []).map(of).join(''));
  return kit.lib.readNote(note).doc.content.map(of);
};
/** The owner writes: the note's blocks as they now are. */
const owner = (note: string, change: (blocks: DocNode[]) => DocNode[]) => {
  const { doc, rev } = kit.lib.readNote(note);
  expect(kit.lib.saveNote(note, { doc: { ...doc, content: change(doc.content) } }, rev).ok).toBe(true);
};
const edit = async (note: string, ...edits: object[]) =>
  (await kit.call('edit_note', { note, rev: revOf(note), edits })).change as string;

describe('"Undo" in a note changed since', () => {
  const typed = (blocks: DocNode[]) => [...blocks, p('own', t('written after'))];

  it('brings blocks taken out side by side back in their order', async () => {
    const note = make(p('a', t('one')), p('b', t('two')), p('c', t('three')), p('d', t('four')));
    const change = await edit(note, { do: 'remove', block: 'b' }, { do: 'remove', block: 'c' });
    owner(note, typed);
    expect(await kit.agent.undo(change)).toEqual({ ok: true });
    expect(words(note)).toEqual(['one', 'two', 'three', 'four', 'written after']);
  });
  it('and also at the head of the note', async () => {
    const note = make(p('a', t('one')), p('b', t('two')), p('c', t('three')));
    const change = await edit(note, { do: 'remove', block: 'a' }, { do: 'remove', block: 'b' });
    owner(note, typed);
    await kit.agent.undo(change);
    expect(words(note)).toEqual(['one', 'two', 'three', 'written after']);
  });
  it('never touches another block that says the same', async () => {
    const note = make(p('a', t('Check this.')), p('b', t('two')));
    const change = await edit(note, { do: 'after', block: 'b', markdown: 'Check this.' });
    // The owner took the app's line out again; the owner's own line of the same words stays.
    owner(note, (blocks) => typed(blocks.slice(0, 2)));
    await kit.agent.undo(change);
    expect(words(note)).toEqual(['Check this.', 'two', 'written after']);
  });
  it('nor one that says what the change wrote, where the changed block was changed again', async () => {
    const note = make(p('a', t('1950')), p('b', t('1949')));
    const change = await edit(note, { do: 'replace', block: 'a', markdown: '1949' });
    owner(note, ([a, ...rest]) => [{ ...a!, content: [t('1951')] }, ...rest]);
    const undone = await kit.agent.undo(change);
    expect(undone.said).toMatch(/stays as it is now/);
    expect(words(note)).toEqual(['1951', '1949']);
  });
  it('brings back a block taken out also where another says the same', async () => {
    const note = make(p('a', t('same')), p('b', t('two')), p('c', t('same')));
    const change = await edit(note, { do: 'remove', block: 'c' });
    owner(note, typed);
    await kit.agent.undo(change);
    expect(words(note)).toEqual(['same', 'two', 'same', 'written after']);
  });
  it('and lines without an id of their own, as many as there were', async () => {
    const rule: DocNode = { type: 'horizontalRule' };
    const note = make(p('a', t('one')), rule, p('b', t('two')), rule, rule, p('c', t('three')));
    const change = await edit(note, { do: 'remove', block: '~4' }, { do: 'remove', block: '~5' });
    expect(words(note)).toEqual(['one', '***', 'two', 'three']);
    owner(note, typed);
    await kit.agent.undo(change);
    expect(words(note)).toEqual(['one', '***', 'two', '***', '***', 'three', 'written after']);
  });
  it('keeps what the owner typed while the change was being written', async () => {
    const note = make(p('a', t('one')), p('b', t('two')));
    // The disk failed at the first try, the owner typed on, and the window wrote both in one go.
    const planned = [p('a', t('by the app')), p('b', t('two'))];
    const done = kit.lib.aiText({ door: 'here', name: 'Claude' }, 'edit_note', note, revOf(note), { doc: { type: 'doc', content: [planned[0]!, p('b', t('two, typed'))] } }, 'Changed a block', undefined, { type: 'doc', content: planned }); // prettier-ignore
    expect(await kit.agent.undo(done.change)).toEqual({ ok: true });
    expect(words(note)).toEqual(['one', 'two, typed']);
  });
});

describe('a note an app made', () => {
  it('and the owner wrote in is not put into the trash by the app’s undo_change', async () => {
    const made = await kit.call('make_note', { title: 'New', markdown: 'by the app' });
    const note = made.note as string;
    owner(note, (blocks) => [...blocks, p('own', t('by the owner'))]);
    expect(await refused(kit.call('undo_change', { change: made.change }))).toMatch(/written in that note since/);
    expect(kit.lib.readNote(note).trashedAt).toBeNull();
    // The owner may, and is told.
    const undone = await kit.agent.undo(made.change as string);
    expect(undone).toMatchObject({ ok: true, said: expect.stringMatching(/in the trash with all its words/) });
    expect(words(note)).toEqual(['by the app', 'by the owner']);
  });
  it('and nobody wrote in goes there as before', async () => {
    const made = await kit.call('make_note', { title: 'New', markdown: 'by the app' });
    await kit.call('undo_change', { change: made.change });
    expect(kit.lib.readNote(made.note as string).trashedAt).not.toBeNull();
  });
});

describe('the brake', () => {
  const notes = (n: number) => Array.from({ length: n }, (_, i) => kit.lib.createNote({ title: `n${i}` }).id);
  it('is not escaped by another name', async () => {
    const ids = notes(25);
    for (const [i, note] of ids.slice(0, 20).entries()) await kit.call('delete_note', { note }, `App ${i % 4}`);
    expect(await refused(kit.call('delete_note', { note: ids[20]! }, 'A new name'))).toMatch(/stopped/);
    expect(kit.lib.readNote(ids[20]!).trashedAt).toBeNull();
    // Once one is stopped, no name gets in by this door, for reading either, and none is written down.
    const known = kit.agent.state().apps.length;
    for (const name of ['App 1', 'Another', 'Claude']) expect(await refused(kit.call('list_tags', {}, name)), name).toMatch(/stopped/); // prettier-ignore
    expect(kit.agent.state().apps).toHaveLength(known);
    const stopped = kit.agent.state().apps.filter((a) => a.stopped);
    expect(stopped.map((a) => a.name)).toEqual(['A new name']);
    kit.agent.letOn(stopped[0]!.id);
    await kit.call('delete_note', { note: ids[20]! }, 'App 1');
    expect(kit.lib.readNote(ids[20]!).trashedAt).not.toBeNull();
  });
  it('counts a note that goes into the trash by undo_change', async () => {
    const changes: string[] = [];
    for (const note of notes(21)) {
      kit.lib.trash([note]);
      changes.push((await kit.call('restore_note', { note })).change as string);
    }
    for (const change of changes.slice(0, 20)) await kit.call('undo_change', { change });
    expect(await refused(kit.call('undo_change', { change: changes[20]! }))).toMatch(/stopped/);
  });
});

describe('a picture whose file never came in', () => {
  it('is said to be missing by read_note and look_at_picture', async () => {
    const note = make(p('a', t('A map: '), { type: 'picture', attrs: { id: 'never-came', caption: 'the delta' } }));
    const { pictures } = await kit.call('read_note', { note });
    expect(pictures).toEqual([
      { picture: 'never-came', caption: 'the delta', missing: 'Its file never came into Aven.' },
    ]);
    expect(await refused(kit.call('look_at_picture', { note, picture: 'never-came' }))).toMatch(/never came into Aven/);
    expect(await refused(kit.call('look_at_picture', { note, picture: 'no such' }))).toMatch(/no such picture/);
    // The note can still be changed around it, and taken back.
    const was = noteRow(kit.lib, note);
    const change = await kit.call('replace_words', { note, rev: revOf(note), block: 'a', words: 'map', with: 'chart' });
    await kit.agent.undo(change.change as string);
    expect(noteRow(kit.lib, note)).toEqual(was);
  });
  it('and one whose file is gone from the disk is said to be', async () => {
    rmSync(kit.lib.pictureFacts(kit.ids.picture)!.path);
    const { pictures } = await kit.call('read_note', { note: kit.ids.money });
    expect(pictures).toMatchObject([{ picture: kit.ids.picture, missing: 'Its file is gone from Aven’s library.' }]);
    expect(await refused(kit.call('look_at_picture', { note: kit.ids.money, picture: kit.ids.picture }))).toMatch(/gone from Aven/); // prettier-ignore
  });
});

describe('"Take back all since"', () => {
  it('takes back every change of that app from there on, and what it had taken back itself stays so', async () => {
    const note = make(p('a', t('one')), p('b', t('two')));
    const other = make(p('c', t('three')));
    const start = noteRow(kit.lib, note);
    const first = (await kit.call('pin_note', { note })).change as string;
    const edited = await edit(note, { do: 'replace', block: 'a', markdown: 'by the app' });
    // The app takes its own edit back, then takes that back, then writes again: an odd and an even chain.
    const back = (await kit.call('undo_change', { change: edited })).change as string;
    await kit.call('undo_change', { change: back });
    await kit.call('tag_note', { note, tag: 'made-up' });
    const tagged = (await kit.call('tag_note', { note: other, tag: 'made-up' })).change as string;
    await kit.call('undo_change', { change: tagged });
    await kit.call('delete_note', { note: other });
    // Another app's change between them is not touched.
    await kit.call('restore_note', { note: other });
    await kit.call('pin_note', { note: other }, 'Another');
    const done = await kit.agent.undoSince(first);
    expect(done).toMatchObject({ ok: true, said: expect.stringMatching(/taken back/) });
    expect(noteRow(kit.lib, note)).toEqual(start);
    expect(words(note)).toEqual(['one', 'two']);
    expect(kit.lib.readNote(other).pinnedAt).not.toBeNull();
    expect(kit.lib.db.prepare('SELECT * FROM note_tags WHERE noteId IN (?, ?)').all(note, other)).toEqual([]);
  });
});
