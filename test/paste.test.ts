/* Pasted text, made up in the shape of what Word, Excel, a web page, a chat, a PDF reader and a mail put on the
   clipboard: no word lost, no look left that a note has not, lists and tables right. */

import { getSchema } from '@tiptap/core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { noteSchema } from '../src/editor/schema';
import type { DocNode } from '../src/shared/doc/types';
import { mended } from '../src/shared/paste/broken';
import { highlightOf, fillOf } from '../src/shared/paste/colour';
import { convert } from '../src/shared/paste/html';
import { isMarkdown, markdownBlocks, plainBlocks } from '../src/shared/paste/plain';
import { textOf } from '../src/shared/paste/tree';
import { readHtml } from './htmlTree';

const file = (name: string) => readFileSync(`test/fixtures/paste/${name}`, 'utf8');
const schema = getSchema(noteSchema());

/** One line for each block, lists by their dashes and tables by their bars. */
function show(nodes: DocNode[], pad = ''): string {
  return nodes
    .map((n) => {
      const inline = (c: DocNode[]) =>
        c.map((x) => (x.type === 'text' ? x.text : x.type === 'hardBreak' ? ' ⏎ ' : `[${x.type}]`)).join('');
      if (n.type === 'paragraph') return `${pad}${inline(n.content ?? [])}\n`;
      if (n.type === 'heading') return `${pad}${'#'.repeat(n.attrs?.level as number)} ${inline(n.content ?? [])}\n`;
      if (n.type === 'codeBlock') return `${pad}code(${String(n.attrs?.language)}): ${inline(n.content ?? [])}\n`;
      if (n.type === 'horizontalRule') return `${pad}---\n`;
      if (n.type === 'listItem' || n.type === 'taskItem') {
        const [p, ...rest] = n.content ?? [];
        const box = n.type === 'taskItem' ? (n.attrs?.checked ? '[x] ' : '[ ] ') : '';
        return `${pad}- ${box}${inline(p?.content ?? [])}\n${show(rest, `${pad}  `)}`;
      }
      if (n.type === 'orderedList') return `${pad}1:${String(n.attrs?.start ?? 1)}\n${show(n.content ?? [], pad)}`;
      if (n.type === 'table')
        return `${(n.content ?? [])
          .map((r) => `${pad}|${(r.content ?? []).map((c) => show(c.content ?? []).trim()).join('|')}|`)
          .join('\n')}\n`;
      if (n.type === 'blockquote') return `${pad}>\n${show(n.content ?? [], `${pad}  `)}`;
      return show(n.content ?? [], pad);
    })
    .join('');
}

/** The editor takes it as it is. */
function valid(blocks: DocNode[]) {
  const node = schema.nodeFromJSON({ type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] });
  node.check();
}

/** Every word of the source that could be seen is in the result. Words marked XHIDDEN were hidden or a button. */
function noWordLost(source: string, blocks: DocNode[]) {
  const seen: string[] = [];
  const visit = (n: ReturnType<typeof readHtml> | string): void => {
    if (typeof n === 'string') seen.push(n);
    // Word's own bullet signs are said by the list.
    else if (!['script', 'style'].includes(n.tag) && !n.attrs.style?.includes('mso-list:Ignore')) n.kids.forEach(visit);
  };
  visit(readHtml(source));
  const words = (s: string) => s.normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const got = new Set(words(JSON.stringify(blocks).replace(/\\n/g, ' ')));
  const lost = seen
    .filter((t) => !t.includes('XHIDDEN'))
    .flatMap(words)
    .filter((w) => !got.has(w));
  expect(lost).toEqual([]);
  expect(JSON.stringify(blocks)).not.toContain('XHIDDEN');
}

const marksOf = (blocks: DocNode[]): string[] => {
  const out = new Set<string>();
  const visit = (n: DocNode) => {
    for (const m of n.marks ?? []) out.add(m.attrs?.color ? `${m.type}:${String(m.attrs.color)}` : m.type);
    (n.content ?? []).forEach(visit);
  };
  blocks.forEach(visit);
  return [...out].sort();
};
const paste = (name: string) => {
  const source = file(name);
  const { blocks, lost } = convert(readHtml(source));
  valid(blocks);
  noWordLost(source, blocks);
  // No look is left that a note does not have.
  expect(JSON.stringify(blocks)).not.toMatch(/style|class|font|#[0-9a-f]{6}/i);
  return { blocks, lost };
};

describe('pasted HTML', () => {
  it('from Word: real lists, the highlight, the table; no look of Word', () => {
    const { blocks } = paste('word.html');
    expect(show(blocks)).toBe(
      [
        '# Fundamental Rights',
        'Part III of the Constitution has six groups of rights.',
        '- Right to equality',
        '  - Before the law',
        '  - Equal protection of the laws',
        '- Right to freedom',
        'Three writs to remember:',
        '1:1',
        '- Habeas corpus',
        '- Mandamus',
        '|Writ|Meaning|',
        '|Certiorari|to be certified|',
        'old view new view H2O x2',
        '',
      ].join('\n'),
    );
    expect(marksOf(blocks)).toEqual([
      'bold',
      'highlight:yellow',
      'italic',
      'strike',
      'subscript',
      'superscript',
      'underline',
    ]);
    const table = blocks.find((b) => b.type === 'table') as DocNode;
    expect(table.content![0]!.content![0]!.attrs).toMatchObject({ fill: 'blue' });
  });

  it('from Excel: the table with its merged cell and coloured head, the hidden row left out', () => {
    const { blocks } = paste('excel.html');
    expect(show(blocks)).toBe(
      [
        '|River|Where it rises|',
        '|Ganga|Gangotri glacier|',
        '|Narmada|Amarkantak & the Maikal hills|',
        '|All three are perennial here|',
        '|Godavari||',
        '',
      ].join('\n'),
    );
    const cells = blocks[0]!.content![0]!.content!;
    expect(cells[0]!.attrs).toMatchObject({ fill: 'yellow' });
    expect(blocks[0]!.content![3]!.content![0]!.attrs).toMatchObject({ colspan: 2, fill: 'green' });
  });

  it('from a web page: headings, nested lists, links, web pictures as chips', () => {
    const { blocks, lost } = paste('web.html');
    expect(show(blocks)).toBe(
      [
        'Home > Economy',
        '## Inflation in plain words',
        '### A short history',
        'Prices rose as the consumer index shows, again.',
        'The bank set a target of four per cent.',
        '- Food',
        '- Fuel',
        '  - Petrol',
        '  - Diesel',
        '1:3',
        '- Third point',
        '>',
        '  Stability first.',
        '---',
        '[picture]',
        'Prices since 2012',
        '[picture][picture]',
        'Water is H2O 🙂 really',
        '',
      ].join('\n'),
    );
    expect(lost).toBe(1); // the picture by a relative address
    expect(marksOf(blocks)).toEqual(['bold', 'highlight:green', 'link', 'subscript']);
    const pictures = JSON.stringify(blocks).match(/"picture","attrs":\{[^}]*\}/g) ?? [];
    expect(pictures).toHaveLength(3);
    expect(pictures[1]).toContain('"px":1,');
  });

  it('from a chat: its headings, table, tasks, code and formula', () => {
    const { blocks } = paste('chat.html');
    expect(show(blocks)).toBe(
      [
        '### Federalism',
        'India is often called quasi-federal. Compare:',
        '|Feature|Federal|Unitary|',
        '|Constitution|written|may be unwritten|',
        '|Courts|independent|one|',
        '- [x] Read Article 1',
        '- [ ] Read Article 246',
        'code(python): def lists():\n    return ["Union", "State", "Concurrent"]',
        'Energy is $E=mc^2$.',
        'Line one ⏎ line two',
        '',
      ].join('\n'),
    );
  });

  it('from a mail: the frame round it is no table, the lists are lists', () => {
    const { blocks, lost } = paste('mail.html');
    expect(lost).toBe(1); // cid: pictures stay in the mail
    expect(show(blocks)).toBe(
      [
        'Dear aspirants,',
        'The mock test is on Sunday. ⏎ Bring a black pen.',
        'Topics:',
        '1:1',
        '- Polity',
        '- Economy',
        '>',
        '  Is it in Hindi too? हाँ, दोनों में।',
        'Regards, ⏎ The study circle',
        '',
      ].join('\n'),
    );
  });

  it('takes a coloured ground for a highlight and no grey or white one', () => {
    expect(highlightOf('rgb(255, 255, 0)')).toBe('yellow');
    expect(highlightOf('#90ee90')).toBe('green');
    expect(highlightOf('#c9e0ff')).toBe('blue');
    expect(highlightOf('rgb(255, 208, 222)')).toBe('pink');
    // Pale, as some apps draw them: still highlights.
    expect(['#dbeddb', '#e6ffed', '#d3e5ef', '#fce7f3', '#fee2e2'].map(highlightOf)).toEqual(['green', 'green', 'blue', 'pink', 'pink']); // prettier-ignore
    expect(['#fef9c3', '#ffedd5', '#fff3bf'].map(highlightOf)).toEqual(['yellow', 'orange', 'yellow']);
    // The paper of a page: cream, ivory, sepia.
    expect(['#faf6ee', '#fdf6e3', '#f5f5dc', '#fffff0', '#f4ecd8'].map(highlightOf)).toEqual([null, null, null, null, null]); // prettier-ignore
    // Every highlight of Aven's own, in the colours it is copied out in.
    const css = readFileSync('src/app/styles/tokens.css', 'utf8');
    const own = [...css.matchAll(/--out-hl-(\w+):\s*(#\w+)/g)].map((m) => [m[1], m[2]!] as const);
    expect(own).toHaveLength(5);
    for (const [name, hex] of own) expect(highlightOf(hex)).toBe(name);
    expect(highlightOf('orange')).toBe('orange');
    for (const none of ['white', '#fff', '#f4f4f4', 'rgb(32, 33, 36)', 'transparent', 'rgba(255, 0, 0, 0)', 'inherit'])
      expect(highlightOf(none)).toBe(null);
    expect(fillOf('#f0f0f0')).toBe('grey');
    expect(fillOf('#ffffff')).toBe(null);
  });

  it('a heading that is a button keeps its words; a button beside words goes', () => {
    const html =
      '<h3><button>Question one</button></h3><p>Its answer</p><h2>A part <button>Copy link</button></h2><p>x <button>Share</button></p>';
    expect(show(convert(readHtml(html)).blocks)).toBe('### Question one\nIts answer\n## A part\nx\n');
  });
  it('a very large page takes little time', () => {
    const row = `<tr>${'<td><span style="font-weight:700">w </span></td>'.repeat(10)}</tr>`;
    const page = `<table>${row.repeat(500)}</table>${'<div>'.repeat(500)}deep${'</div>'.repeat(500)}`;
    const source = readHtml(page);
    const t = performance.now();
    valid(convert(source).blocks);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});

describe('pasted plain text', () => {
  it('knows Markdown by two signs or a table, and nothing else for it', () => {
    expect(isMarkdown(file('chat.txt'))).toBe(true);
    expect(isMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toBe(true);
    expect(isMarkdown('1. one\n2. two\nplain words')).toBe(false);
    expect(isMarkdown('A ** in the middle of words\nand - a dash')).toBe(false);
    expect(isMarkdown(file('pdf.txt'))).toBe(false);
  });

  it('reads it as headings, bold, a table and a list', () => {
    const blocks = markdownBlocks(file('chat.txt'));
    valid(blocks);
    expect(show(blocks)).toBe(
      [
        '## Panchayati Raj',
        'The 73rd Amendment gave it a place in the Constitution.',
        '|Tier|Head|',
        '|Village|Sarpanch|',
        '|Block|Pramukh|',
        '- Gram Sabha',
        '- Finance Commission of the State',
        '',
      ].join('\n'),
    );
    expect(marksOf(blocks)).toEqual(['bold']);
  });

  it('keeps what a note cannot point at as words', () => {
    const blocks = markdownBlocks(
      '## A\n\nSee [[Old note|there]] and ![a map](attachments/' +
        'a'.repeat(8) +
        '-' +
        'a'.repeat(4) +
        '-' +
        'a'.repeat(4) +
        '-' +
        'a'.repeat(4) +
        '-' +
        'a'.repeat(12) +
        '.png) **now**',
    );
    valid(blocks);
    expect(show(blocks)).toBe('## A\nSee [[Old note|there]] and a map now\n');
  });

  it('else each line is a paragraph', () => {
    const blocks = plainBlocks('\none\n\n\ntwo\n  three\n\n');
    valid(blocks);
    expect(show(blocks)).toBe('one\n\ntwo\n  three\n');
  });
});

describe('what a PDF broke', () => {
  it('is joined again, with its bullets, and no word is lost', () => {
    const raw = plainBlocks(file('pdf.txt'));
    const good = mended(raw) as DocNode[];
    valid(good);
    expect(show(good)).toBe(
      [
        'Rule of Law',
        '- The powers of the government are not absolute and are limited by a body of laws called the Constitution. It binds every officer of the State, however high the office may be.',
        '- Thus, the government has to subscribe to this body of laws, as its legitimacy depends on it. Hence, it abhors absolutism and any power that answers to nobody at all.',
        '',
      ].join('\n'),
    );
  });
  it('clean words are left as they are', () => {
    expect(mended(plainBlocks('One line.\nAnother line.'))).toBe(null);
    expect(mended(markdownBlocks(file('chat.txt')))).toBe(null);
    const { blocks } = convert(readHtml(file('chat.html')));
    expect(mended(blocks)).toBe(null);
    expect(textOf('x')).toBe('x');
  });
});
