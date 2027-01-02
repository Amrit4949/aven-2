/* What phase 15 brought, and an AI app: a cell's colour, a wider table, letter spacing, a contents list, a heading's id
   and a video. An app that writes a block with one of them anew is refused with a word it can act on, or keeps it; one
   that changes words beside it in place keeps it; what it takes out comes back by "Undo". All of it is made up. */

import { afterEach, beforeEach, expect, it } from 'vitest';
import type { DocNode } from '../src/shared/doc/types';
import { makeKit, p, t, type Kit } from './fixtures/agentKit';

let kit: Kit;
beforeEach(() => {
  kit = makeKit();
});
afterEach(() => {
  expect(kit.failures).toEqual([]);
  kit.close();
});

const PAGE = { size: 17, spacing: 4, room: 'more' } as const;
const cell = (words: string, attrs: Record<string, unknown> = {}): DocNode => ({ type: 'tableCell', attrs, content: [p(null, t(words))] }); // prettier-ignore
const table = (bid: string, attrs: Record<string, unknown>, ...cells: DocNode[]): DocNode => ({ type: 'table', attrs: { bid, ...attrs }, content: [{ type: 'tableRow', content: cells }] }); // prettier-ignore
const make = (...content: DocNode[]) => kit.lib.createNote({ title: 'New kinds', page: PAGE, doc: { type: 'doc', content } }).id; // prettier-ignore
const edit = (note: string, edits: object[]) => kit.call('edit_note', { note, rev: kit.lib.readNote(note).rev, edits });
const told = (work: Promise<unknown>) => work.then(() => 'done', (e: Error) => e.message); // prettier-ignore
const kinds: [string, () => DocNode, string][] = [
  ['a coloured cell', () => table('x', {}, cell('one', { fill: 'green' }), cell('two')), 'the colours of its cells'],
  ['a wider table', () => table('x', { wide: true, width: 240 }, cell('one'), cell('two')), 'the width of a table'],
  ['a contents list', () => ({ type: 'contents', attrs: { bid: 'x', look: 'folds', depth: 2, fill: 'blue', ink: 'red' } }), 'a contents list'], // prettier-ignore
  ['a video', () => p('x', t('one '), { type: 'video', attrs: { id: 'a'.repeat(32), name: 'Class.mp4', width: 60 } }), 'a video'], // prettier-ignore
  ['a video in a callout', () => ({ type: 'callout', attrs: { bid: 'x', kind: 'tip' }, content: [p(null, t('one')), p(null, { type: 'video', attrs: { id: 'a'.repeat(32), name: 'C.mp4' } })] }), 'a video'], // prettier-ignore
];

for (const [name, block, lost] of kinds)
  it(`${name}: not written over, kept by a change in place, and back by "Undo"`, async () => {
    const note = make(p('a', t('before')), block(), p('b', t('after')));
    const was = kit.lib.db.prepare('SELECT doc FROM notes WHERE id = ?').get(note);
    expect(await told(edit(note, [{ do: 'replace', block: 'x', markdown: 'New words.' }]))).toContain(lost);
    expect(kit.lib.db.prepare('SELECT doc FROM notes WHERE id = ?').get(note)).toEqual(was);
    // Beside it, before it, and in its own words.
    await edit(note, [{ do: 'replace', block: 'a', markdown: 'Other words.' }, { do: 'before', block: 'x', markdown: 'More.' }]); // prettier-ignore
    const kept = () => kit.lib.readNote(note).doc.content.find((n) => n.attrs?.bid === 'x');
    expect(kept()).toEqual(block());
    if (JSON.stringify(block()).includes('one')) {
      const rev = kit.lib.readNote(note).rev;
      await kit.call('replace_words', { note, rev, block: 'x', words: 'one', with: 'three' });
      expect(JSON.stringify(kept()).replace('three', 'one')).toBe(JSON.stringify(block()));
    }
    const before = kit.lib.readNote(note).doc;
    const { change } = await edit(note, [{ do: 'remove', block: 'x' }]);
    expect(kept()).toBeUndefined();
    await kit.call('undo_change', { change });
    expect(kit.lib.readNote(note).doc).toEqual(before);
    expect(kit.lib.readNote(note).page).toEqual(PAGE);
  });

it('a heading written anew keeps its id, and the note its letter spacing and room', async () => {
  const heading: DocNode = { type: 'heading', attrs: { bid: 'x', level: 2 }, content: [t('Delta')] };
  const note = make(heading, p('a', t('words')));
  await edit(note, [{ do: 'replace', block: 'x', markdown: '### Delta of the Ganga' }]);
  expect(kit.lib.headingNames([[note, 'x']])).toEqual(['Delta of the Ganga']);
  // What an app makes has no look of its own: it is as notes were before.
  const made = await kit.call('make_note', { title: 'Made', markdown: 'words' });
  expect(kit.lib.readNote(String(made.note)).page).toEqual({});
  expect(kit.lib.readNote(note).page).toEqual(PAGE);
});

it('a video or a contents list cannot be written by an app, and it is told so', async () => {
  const note = make(p('a', t('words')));
  const why = await told(edit(note, [{ do: 'after', block: 'a', markdown: '<span data-video="a video">Class.mp4</span>' }])); // prettier-ignore
  expect(why).toContain('A video cannot be added or written here');
  // Read as words, never as a list that is not there.
  await edit(note, [{ do: 'after', block: 'a', markdown: '[A contents list]' }]);
  expect(kit.lib.readNote(note).doc.content.some((n) => n.type === 'contents')).toBe(false);
});
