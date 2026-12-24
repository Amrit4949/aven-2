/* Finding and replacing inside one note: the places of the words, also with Hindi, over two ways of writing and
   with a picture between; and that replacing keeps what it must. */
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { findIn, foldText, replaceHits, type Hit } from '../src/editor/plugins/find';
import { noteSchema } from '../src/editor/schema';
import type { DocMark, DocNode } from '../src/shared/doc/types';

const schema = getSchema(noteSchema());
const t = (text: string, ...marks: DocMark[]): DocNode => ({
  type: 'text',
  text,
  ...(marks.length ? { marks } : {}),
});
const bold = { type: 'bold' as const };
const italic = { type: 'italic' as const };
const tick = { type: 'ink' as const, attrs: { id: 'i1', color: 'red', strokes: [] } };
const remark = { type: 'comment' as const, attrs: { id: 'c1' } };
const picture: DocNode = { type: 'picture', attrs: { id: 'f'.repeat(32) } };
const link: DocNode = { type: 'noteLink', attrs: { id: 'n2', title: 'Rivers' } };
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
const state = (...content: DocNode[]) =>
  EditorState.create({ schema, doc: schema.nodeFromJSON({ type: 'doc', content }) });
const read = (s: EditorState, hits: Hit[]) => hits.map((h) => s.doc.textBetween(h.from, h.to));

describe('the places of words in a note', () => {
  it('runs over two ways of writing', () => {
    const s = state(p(t('The Constit'), t('ution', bold), t(' of India', italic)));
    const hits = findIn(s.doc, ['constitution of'], false);
    expect(read(s, hits)).toEqual(['Constitution of']);
  });

  it('counts a picture and a link as one sign each, and never joins words over them', () => {
    const s = state(p(t('ab'), picture, t('cd '), link, t(' cd')));
    expect(findIn(s.doc, ['bc'], false)).toEqual([]);
    expect(findIn(s.doc, ['Rivers'], false)).toEqual([]);
    const hits = findIn(s.doc, ['cd'], false);
    expect(read(s, hits)).toEqual(['cd', 'cd']);
    // 1 is the start of the words; the picture takes one place, the link another.
    expect(hits).toEqual([
      { from: 4, to: 6 },
      { from: 9, to: 11 },
    ]);
  });

  it('finds Hindi typed one way in Hindi typed the other, and keeps the places', () => {
    // क़ as one sign (U+0958) is written as two after NFC.
    const s = state(p(t('भारत का संविधान और \u0958लम')), p(t('संवि'), t('धान सभा', bold)));
    expect(read(s, findIn(s.doc, ['संविधान'], false))).toEqual(['संविधान', 'संविधान']);
    expect(read(s, findIn(s.doc, ['\u0915\u093cलम'], false))).toEqual(['\u0958लम']);
    expect(read(s, findIn(s.doc, ['\u0958लम'], false))).toEqual(['\u0958लम']);
    // What follows the one sign stands where it stands.
    expect(read(s, findIn(s.doc, ['लम'], false))).toEqual(['लम']);
  });

  it('takes é typed in two parts and in one for the same', () => {
    const s = state(p(t('Cafe\u0301 and café')));
    expect(read(s, findIn(s.doc, ['café'], false))).toEqual(['Cafe\u0301', 'café']);
  });

  it('cares about capitals only when asked', () => {
    const s = state(p(t('India india INDIA')));
    expect(findIn(s.doc, ['india'], false)).toHaveLength(3);
    expect(read(s, findIn(s.doc, ['india'], true))).toEqual(['india']);
  });

  it('gives each block its own text, also a table cell and a hidden answer', () => {
    const s = state(
      p(t('one rule')),
      {
        type: 'details',
        content: [
          { type: 'detailsSummary', content: [t('which rule')] },
          { type: 'detailsContent', content: [p(t('the rule'))] },
        ],
      },
      { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('rule'))] }] }] },
    );
    expect(read(s, findIn(s.doc, ['rule'], false))).toEqual(['rule', 'rule', 'rule', 'rule']);
    expect(findIn(s.doc, ['rulewhich'], false)).toEqual([]);
  });

  it('stops at 5,000 and finds several words in the order of the note', () => {
    const s = state(p(t('ab '.repeat(6000))));
    expect(findIn(s.doc, ['ab'], false)).toHaveLength(5000);
    const two = state(p(t('monsoon rain over India; India again')));
    expect(read(two, findIn(two.doc, ['india', 'rain'], false, true))).toEqual(['rain', 'India', 'India']);
  });

  it('lights a searched word where a word begins with it, else inside words', () => {
    const s = state(p(t('rate and integrate')));
    expect(findIn(s.doc, ['rat'], false, true)).toEqual([{ from: 1, to: 4 }]);
    expect(read(s, findIn(s.doc, ['tegr'], false, true))).toEqual(['tegr']);
  });

  it('maps Hindi letter by letter', () => {
    const { text, from, to } = foldText('a\u0958b', false);
    expect(text).toBe('a\u0915\u093cb');
    expect(Array.from(from)).toEqual([0, 1, 1, 2]);
    expect(Array.from(to)).toEqual([1, 2, 2, 3]);
  });
});

describe('replacing', () => {
  const marks = (s: EditorState) => {
    const out: string[] = [];
    s.doc.descendants((n) => {
      if (n.isText)
        out.push(
          `${n.text}:${n.marks
            .map((m) => m.type.name)
            .sort()
            .join('+')}`,
        );
      return true;
    });
    return out;
  };

  it('puts every hit in one step, with the looks of its first letter', () => {
    const s = state(p(t('Gov', bold), t('ernor and governor')), p(t('GOVERNOR', italic)));
    const tr = replaceHits(s, findIn(s.doc, ['governor'], false), 'Speaker')!;
    const after = s.apply(tr);
    expect(marks(after)).toEqual(['Speaker:bold', ' and Speaker:', 'Speaker:italic']);
    expect(tr.getMeta('uiEvent')).toBe('replace');
  });

  it('keeps a mark of the pen and a comment that stand on a later letter', () => {
    const s = state(p(t('Article ', bold), t('21', tick, remark), t(' end')));
    const after = s.apply(replaceHits(s, findIn(s.doc, ['Article 21'], false), 'Art. 21A')!);
    expect(marks(after)).toEqual(['Art. 21A:bold+comment+ink', ' end:']);
  });

  it('leaves words that already read so, with all their looks', () => {
    const s = state(p(t('In', bold), t('dia and india')));
    const after = s.apply(replaceHits(s, findIn(s.doc, ['india'], false), 'India')!);
    expect(marks(after)).toEqual(['In:bold', 'dia and India:']);
    expect(replaceHits(after, findIn(after.doc, ['India'], true), 'India')).toBeNull();
  });

  it('takes words away when nothing is put in their place, and never a picture', () => {
    const s = state(p(t('old '), picture, t(' old')));
    const after = s.apply(replaceHits(s, findIn(s.doc, ['old'], false), '')!);
    expect(after.doc.textBetween(1, after.doc.content.size - 1, undefined, '*')).toBe(' * ');
  });
});
