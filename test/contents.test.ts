/* The contents list away from the screen: its numbers, what it adds to a note's words (nothing), what the helper and
   AI apps are given of it, and how Markdown says it. */
import { getSchema } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { noteSchema } from '../src/editor/schema';
import { lostBy } from '../src/shared/agent/survives';
import { writeBlock } from '../src/shared/agent/write';
import { carries, readable, toMarkdown } from '../src/shared/ai/send';
import { contentsLines, topHeadings } from '../src/shared/doc/contents';
import { readFacts } from '../src/shared/doc/read';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import { anchorsOf } from '../src/shared/markdown/anchors';
import { onlyKnown, writeMarkdown } from '../src/shared/markdown/write';

const t = (text: string): DocNode => ({ type: 'text', text });
const p = (text: string): DocNode => ({ type: 'paragraph', content: [t(text)] });
const h = (level: number, bid: string, text: string): DocNode => ({
  type: 'heading',
  attrs: { level, bid },
  content: text ? [t(text)] : [],
});
const list = (attrs: Record<string, unknown> = {}): DocNode => ({ type: 'contents', attrs });
const doc = (...content: DocNode[]): NoteDoc => ({ type: 'doc', content });
const note = (attrs: Record<string, unknown> = {}) =>
  doc(
    list(attrs),
    h(2, 'a', 'Rivers'),
    h(3, 'b', 'Ganga'),
    { type: 'callout', content: [h(1, 'x', 'Inside a callout')] },
    h(1, 'c', 'पर्वत'),
    h(2, 'd', 'हिमालय'),
    h(2, 'e', ''),
    h(3, 'f', 'Passes'),
    p('Words.'),
  );

describe('a contents list', () => {
  it('numbers the headings at the top of the note that have words, by what stands under what', () => {
    const lines = contentsLines(topHeadings(note()), 3).map((l) => `${l.number} ${l.depth} ${l.words} ${l.under}`);
    expect(lines).toEqual(['1 0 Rivers ', '1.1 1 Ganga ', '2 0 पर्वत ', '2.1 1 हिमालय c', '2.1.1 2 Passes c']);
    expect(contentsLines(topHeadings(note()), 1).map((l) => l.words)).toEqual(['पर्वत']);
    const medium = doc(h(2, 'a', 'One'), h(2, 'b', 'Two'));
    expect(contentsLines(topHeadings(medium), 3).map((l) => l.number)).toEqual(['1', '2']);
  });

  it('adds nothing to the words of a note, their count or what is sent to the helper', () => {
    const without = doc(...note().content.slice(1));
    expect(readFacts(note())).toMatchObject({ text: readFacts(without).text, words: readFacts(without).words });
    expect(toMarkdown(readable(note(), () => false).doc)).toBe(toMarkdown(readable(without, () => false).doc));
    // An answer could not take its place: it would be lost.
    expect(carries(doc(list(), p('Words.')))).toBe(false);
  });

  it('is kept, and shown to an AI app as what it is, not to be written over', () => {
    expect(onlyKnown(note())).toBe(true);
    expect(writeBlock(list({ look: 'folds' }))).toBe('[A contents list]');
    expect(lostBy(list(), getSchema(noteSchema()))).toBe('a contents list');
    expect(lostBy({ type: 'callout', content: [list()] }, getSchema(noteSchema()))).toBe('a contents list');
  });

  it('is a list of the headings in Markdown, each a link to its heading', () => {
    const page = doc(list({ look: 'numbers' }), h(1, 'a', 'Rivers'), h(2, 'b', 'गंगा की धारा'), h(1, 'c', 'Rivers'));
    const of = anchorsOf('Study', page);
    const md = writeMarkdown(page, { file: () => null, note: () => null, own: 'me', heading: (_id, a) => of(a) });
    expect(md).toContain('1. [Rivers](#rivers)\n    1. [गंगा की धारा](<#गंगा-की-धारा>)\n2. [Rivers](#rivers-1)');
    const bullets = doc(list({ look: 'bullets', depth: 1 }), ...page.content.slice(1));
    expect(writeMarkdown(bullets, { file: () => null, note: () => null })).toContain('- Rivers\n- Rivers\n');
    // Inside a table only HTML is read.
    const cell = { type: 'tableCell', attrs: { colspan: 2 }, content: [list()] };
    const table = { type: 'table', content: [{ type: 'tableRow', content: [cell] }] };
    const inside = writeMarkdown(doc(table, ...page.content.slice(1)), { file: () => null, note: () => null });
    expect(inside).toContain('<ol><li>Rivers<ol><li>गंगा की धारा</li></ol></li><li>Rivers</li></ol>');
  });
});
