/* Folding is remembered apart from the note: what is kept, and that a heading is found again at the next opening
   also in a note that holds no ids yet. */
import { getSchema } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { withIds } from '../src/editor/openDoc';
import { toKeep } from '../src/editor/plugins/folding';
import { noteSchema } from '../src/editor/schema';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';

const schema = getSchema(noteSchema());
const heading = (text: string, attrs: Record<string, unknown> = {}): DocNode => ({
  type: 'heading',
  attrs: { level: 2, ...attrs },
  content: [{ type: 'text', text }],
});
const doc = (...content: DocNode[]): NoteDoc => ({ type: 'doc', content });
const bids = (d: NoteDoc) => d.content.map((n) => String(n.attrs?.bid));

describe('the ids of headings', () => {
  it('are the same at every opening, also of two headings that read alike', () => {
    const note = doc(heading('Polity'), heading('Polity'), heading('राज्य सभा'), heading('Polity', { level: 3 }));
    const first = bids(withIds(note));
    expect(bids(withIds(note))).toEqual(first);
    expect(new Set(first).size).toBe(4);
  });
  it('that a note already holds are left as they are', () => {
    const note = doc(heading('Polity', { bid: 'abc' }), heading('Economy', { bid: 'abc' }));
    const [a, b] = bids(withIds(note));
    expect(a).toBe('abc');
    expect(b).not.toBe('abc');
  });
});

describe('what is kept of a note’s folds', () => {
  it('is only what differs from the note, of headings that are there', () => {
    const d = schema.nodeFromJSON(
      doc(heading('A', { bid: 'a', folded: true }), heading('B', { bid: 'b' }), heading('C', { bid: 'c' })),
    );
    const own = new Map([
      ['a', true],
      ['b', true],
      ['c', false],
      ['gone', true],
    ]);
    expect(toKeep(d, own)).toEqual({ b: true });
  });
});
