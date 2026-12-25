/* Hidden answers: which tables of older notes are answer tables, what they become, and that opening one is no
   change of the note. */
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { answerTables, turnTables } from '../src/editor/commands/answers';
import { lastSign } from '../src/editor/plugins/hiddenAnswer';
import { noteSchema } from '../src/editor/schema';
import type { DocNode } from '../src/shared/doc/types';

const schema = getSchema(noteSchema());
const t = (text: string): DocNode => ({ type: 'text', text });
const p = (text: string, ...more: DocNode[]): DocNode => ({ type: 'paragraph', content: [t(text), ...more] });
const table = (...cells: string[]): DocNode => ({
  type: 'table',
  content: [{ type: 'tableRow', content: cells.map((c) => ({ type: 'tableCell', content: [p(c)] })) }],
});
const answer = (line: string, ...content: DocNode[]): DocNode => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [t(line)] },
    { type: 'detailsContent', content },
  ],
});
const state = (...content: DocNode[]) =>
  EditorState.create({ schema, doc: schema.nodeFromJSON({ type: 'doc', content }) });
const turned = (...content: DocNode[]) => {
  const tr = state(...content).tr;
  turnTables(tr);
  tr.doc.check();
  return tr.doc.toJSON().content as DocNode[];
};
/** Without the ids, which are not there until the editor gives them. */
const bare = (nodes: DocNode[]): unknown =>
  JSON.parse(JSON.stringify(nodes, (k, v) => (k === 'attrs' ? undefined : v)));

describe('tables that hold an answer', () => {
  it('are those of one cell that begins with Answer, Ans, Explanation or उत्तर', () => {
    for (const words of ['Answer: (b)', 'ans. 2', 'Ans - yes', 'EXPLANATION', 'उत्तर: (घ)', 'उत्तर'])
      expect(answerTables(state(table(words)).doc), words).toHaveLength(1);
    for (const words of ['Answers', 'Ansari was there', 'The answer', 'उत्तराखंड', 'Explanations', ''])
      expect(answerTables(state(table(words || ' ')).doc), words).toHaveLength(0);
    expect(answerTables(state(table('Answer', 'another cell')).doc)).toHaveLength(0);
  });

  it('take the line before as the visible line when it asks or is an option', () => {
    for (const line of [
      'Which house is permanent?',
      'Which? (2019)',
      '(d) Neither 1 nor 2',
      'c) only 3',
      'घ) कोई नहीं',
      'कौन सा सदन स्थायी है？',
    ])
      expect(bare(turned(p(line), table('Answer: the Rajya Sabha'))), line).toEqual(
        bare([answer(line, p('Answer: the Rajya Sabha'))]),
      );
  });

  it('leave another line, a picture line and a list where they are', () => {
    const list: DocNode = { type: 'bulletList', content: [{ type: 'listItem', content: [p('(a) one?')] }] };
    const picture = p('Which is it?', { type: 'picture', attrs: { id: 'f'.repeat(32) } });
    for (const before of [p('Some facts about the Council.'), list, picture])
      expect(bare(turned(before, table('उत्तर: हाँ')))).toEqual(bare([before, answer('Answer', p('उत्तर: हाँ'))]));
  });

  it('are all turned at once, also one inside a list and two in a row', () => {
    const item: DocNode = { type: 'listItem', content: [p('Is it so?'), table('Ans: yes')] };
    const out = turned(p('First?'), table('Answer 1'), table('Answer 2'), { type: 'bulletList', content: [item] });
    expect(bare(out)).toEqual(
      bare([
        answer('First?', p('Answer 1')),
        answer('Answer', p('Answer 2')),
        // The first line of a list item stays: an item begins with a line.
        {
          type: 'bulletList',
          content: [{ type: 'listItem', content: [p('Is it so?'), answer('Answer', p('Ans: yes'))] }],
        },
      ]),
    );
  });
});

describe('one Backspace in the visible line', () => {
  it('takes an emoji as a whole, and of Hindi the last sign', () => {
    const takes = (text: string) => text.slice(0, text.length - lastSign(text));
    for (const emoji of ['😀', '❤️', '👍🏽', '👨‍👩‍👧', '🇮🇳', '1️⃣']) expect(takes(`a ${emoji}`), emoji).toBe('a ');
    expect(takes('क्षेत्र')).toBe('क्षेत्');
    expect(takes('राज्य सभा')).toBe('राज्य सभ');
    expect(takes('ab')).toBe('a');
    expect(lastSign('')).toBe(0);
  });
});
