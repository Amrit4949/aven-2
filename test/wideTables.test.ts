/* A table wider than the page, away from the screen: a table that was never widened is saved without a word of it,
   a wide one comes back from a trip as it was, and an AI app that changes its words keeps how wide it is. */
import { getSchema } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { shareOf } from '../src/editor/plugins/fitTable';
import { noteSchema } from '../src/editor/schema';
import { lostBy } from '../src/shared/agent/survives';
import type { DocNode } from '../src/shared/doc/types';
import { makeKit, p, t } from './fixtures/agentKit';

const schema = getSchema(noteSchema());
const cell = (words: string): DocNode => ({ type: 'tableCell', attrs: { colwidth: [300] }, content: [p(null, t(words))] }); // prettier-ignore
const table = (attrs: Record<string, unknown> = {}): DocNode => ({
  type: 'table',
  attrs,
  content: [{ type: 'tableRow', content: [cell('the monsoon'), cell('the rivers')] }],
});
const saved = (node: DocNode) => JSON.stringify(schema.nodeFromJSON(node).toJSON());

describe('a wider table', () => {
  it('leaves nothing in a table that was never made wider, whatever its width says', () => {
    for (const attrs of [{}, { width: 60 }, { width: 150 }]) expect(saved(table(attrs))).not.toContain('"wide"');
  });
  it('is kept as it was', () => {
    const back = JSON.parse(saved(table({ width: 260, wide: true }))) as DocNode;
    expect(back.attrs).toMatchObject({ width: 260, wide: true });
  });
  it('is a share of the page above 100, at most 500; a little past the edge is the whole page', () => {
    expect([shareOf(60, 100), shareOf(99.6, 100), shareOf(101.9, 100), shareOf(103, 100), shareOf(900, 100)]).toEqual([60, null, null, 103, 500]); // prettier-ignore
  });
  it('cannot be written anew from Markdown, and keeps how wide it is when its words are changed', async () => {
    expect(lostBy(table({ width: 260, wide: true }), schema)).not.toBeNull();
    const kit = makeKit();
    const id = kit.lib.createNote({ doc: { type: 'doc', content: [table({ bid: 'wt', width: 260, wide: true })] } }).id;
    await kit.call('replace_words', { note: id, rev: 1, block: 'wt', words: 'monsoon', with: 'winter rain' });
    const after = kit.lib.readNote(id).doc.content[0]!;
    expect(after.attrs).toMatchObject({ width: 260, wide: true });
    expect(JSON.stringify(after)).toContain('winter rain');
    expect(after.content![0]!.content![0]!.attrs).toMatchObject({ colwidth: [300] });
    kit.close();
  });
});
