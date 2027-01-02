/* Bold and highlights from elsewhere: from the old Aven, as plain text with its signs or as the HTML a browser
   writes, and from pages that say "bold" in other ways. */

import { getSchema } from '@tiptap/core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { noteSchema } from '../src/editor/schema';
import type { DocNode } from '../src/shared/doc/types';
import { convert } from '../src/shared/paste/html';
import { readPlain } from '../src/shared/paste/plain';
import { runs } from './fixtures/looks';
import { readHtml } from './htmlTree';

const schema = getSchema(noteSchema());
const check = (blocks: DocNode[]) => {
  schema.nodeFromJSON({ type: 'doc', content: blocks }).check();
  return blocks;
};
const file = (name: string) => readFileSync(`test/fixtures/paste/${name}`, 'utf8');
const pasted = (html: string) => runs(check(convert(readHtml(html)).blocks));
const typed = (text: string) => runs(check(readPlain(text)));

describe('the old Aven’s signs in plain text', () => {
  it.each([
    ['only bold', 'a **bold** word', ['a |', 'bold|bold', ' word|']],
    ['only a highlight', 'a ==yellow== word', ['a |', 'yellow|highlight(yellow)', ' word|']],
    ['the coloured ones', '=={green}one== =={blue}two==', ['one|highlight(green)', ' |', 'two|highlight(blue)']],
    ['raised and lowered', 'x^^2^^ and H^^{sub}2^^O', ['x|', '2|superscript', ' and H|', '2|subscript', 'O|']],
    ['a key term', '==**Term**==: meaning', ['Term|bold+highlight(yellow)', ': meaning|']],
    ['a key term in a point', '- ==**Term**==: meaning', ['Term|bold+highlight(yellow)', ': meaning|']],
    ['two lines', '==one==\n==two==', ['one|highlight(yellow)', 'two|highlight(yellow)']],
    ['Hindi', 'यह ==राज्य== है', ['यह |', 'राज्य|highlight(yellow)', ' है|']],
    [
      'struck, slanted and code',
      '~~gone~~ *one* _two_ `x`',
      ['gone|strike', ' |', 'one|italic', ' |', 'two|italic', ' |', 'x|code'],
    ],
    ['in brackets', '(**bold**), "==lit=="', ['(|', 'bold|bold', '), "|', 'lit|highlight(yellow)', '"|']],
  ])('%s', (_name, text, expected) => {
    expect(typed(text)).toEqual(expected);
  });

  it.each([
    'if a == b and c == d',
    'if a==b && c==d',
    '2**3 and 4**5',
    'A ** in the middle ** of words',
    'Press ^^ twice ^^ to go up',
    '== a heading of another kind ==',
    '**** four stars ****',
    'half a ==sign',
    '` 500 crore and ` 200 crore',
    'GDP* rose, *provisional',
    'https://example.org/_next_/page',
    'snake_case_name and my_file_',
    'https://example.org/a?x==1&y==2',
    'plain words, nothing else',
  ])('“%s” stays as typed', (text) => {
    expect(typed(text)).toEqual([`${text}|`]);
  });

  it('looks for them on a line of 60,000 signs in little time', () => {
    for (const piece of ['*a ', '**a ', ' _a', ' `a', ' ==a', ' ~~a', '^^a', '\\']) {
      const line = piece.repeat(Math.ceil(60_000 / piece.length));
      const began = performance.now();
      readPlain(line);
      expect(performance.now() - began, piece).toBeLessThan(2000);
    }
  });

  it('reads lines with signs as the old notes were read: a single line break stays', () => {
    const blocks = readPlain('**one**\ntwo');
    expect(runs(check(blocks))).toEqual(['one|bold', 'two|']);
    expect(JSON.stringify(blocks)).toContain('hardBreak');
  });
});

describe('the old Aven’s HTML', () => {
  it('as the browser writes it: bold, and each highlight in its colour', () => {
    expect(pasted(file('old-browser.html'))).toEqual([
      'A made-up head|',
      'Plain |',
      'bold words|bold',
      ' and |',
      'yellow words|highlight(yellow)',
      ' then |',
      'green |highlight(green)',
      'both|bold+highlight(green)',
      ' and |',
      'blue|highlight(blue)',
      '.|',
      'Term|bold+highlight(yellow)',
      ': meaning|',
    ]);
  });

  it('with a cream page behind it: the ground is no highlight', () => {
    expect(pasted(file('old-browser-cream.html'))).toEqual([
      'plain |',
      'bold words|bold',
      ' and |',
      'yellow words|highlight(yellow)',
    ]);
  });

  it('as an editor writes its own copy, with no styles: each highlight keeps its colour', () => {
    expect(pasted(file('old-editor.html'))).toEqual([
      'Plain |',
      'bold words|bold',
      ' and |',
      'yellow words|highlight(yellow)',
      ' then |',
      'green words|highlight(green)',
      ', |',
      'blue words|highlight(blue)',
      ' and |',
      'pink words|highlight(pink)',
      '.|',
    ]);
  });
});

describe('bold in other people’s HTML', () => {
  it('by <b>, <strong> or a weight of 600 and more', () => {
    const html =
      '<p><b>one</b> <strong>two</strong> <span style="font-weight:600">three</span> <span style="font-weight: bold">four</span> <span style="font-weight:500">five</span></p>';
    expect(pasted(html)).toEqual(['one|bold', ' |', 'two|bold', ' |', 'three|bold', ' |', 'four|bold', ' five|']);
  });

  it('never by what says that its weight is normal', () => {
    const html =
      '<b style="font-weight:normal"><p><span style="font-weight:400">plain </span><span style="font-weight:700">bold</span></p></b><p><strong><span style="font-weight: 400">plain too</span></strong></p>';
    expect(pasted(html)).toEqual(['plain |', 'bold|bold', 'plain too|']);
  });
});
