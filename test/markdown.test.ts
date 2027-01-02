/* The note as Markdown: every word of it is there, read by a parser that knows nothing of Aven. */

import { readFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getSchema } from '@tiptap/core';
import { Node } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { noteSchema } from '../src/editor/schema';
import { Library } from '../src/main/library/library';
import type { DocMark, DocNode, NoteDoc } from '../src/shared/doc/types';
import { drawingSvg, HIGHLIGHTER, LINES, PAPER, PEN } from '../src/shared/ink/svg';
import { letters } from '../src/shared/legacy/check';
import { writeMarkdown, type MarkdownPlaces } from '../src/shared/markdown/write';
import { all, shown, tree } from './fixtures/readMarkdown';
import { randomNote } from './fixtures/randomNote';
import { fill } from './fixtures/study';

const places: MarkdownPlaces = {
  file: (id) => (id === 'gone' ? null : `../_aven/files/${id}.png`),
  note: (id) => (id === 'gone' ? null : `../भूगोल/${id} (2).md`),
  drawing: (_svg, n) => `../_aven/files/drawing-x-${n}.svg`,
};
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
const t = (text: string, ...marks: (DocMark | DocMark['type'])[]): DocNode => ({
  type: 'text',
  text,
  ...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}),
});
const write = (...content: DocNode[]) => writeMarkdown({ type: 'doc', content }, places);

/** The words a contents list shows: those of the headings at the top of the note, down to its depth. */
function listed(doc: DocNode, depth: number): string {
  const of = (n: DocNode): string => {
    if (n.type === 'picture') return '';
    return words(n, doc);
  };
  return (doc.content ?? [])
    .filter((n) => n.type === 'heading' && Number(n.attrs?.level) <= depth)
    .map((n) => (n.content ?? []).map(of).join(''))
    .join(' ');
}

/** The words of a note as the app shows them. Written here once more, so that it knows nothing of the writer. */
function words(n: DocNode, doc: DocNode = n): string {
  const a = n.attrs ?? {};
  if (n.type === 'contents') return ` ${listed(doc, Number(a.depth ?? 3))} `;
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'picture') return a.caption || a.src === null || (a.id && a.id !== 'gone') ? ` ${String(a.caption)} ` : ' picture on the web '; // prettier-ignore
  if (n.type === 'attachment' || n.type === 'recording') return ` ${String(a.name)} `;
  if (n.type === 'noteLink') return ` ${String(a.label ?? a.title)} `;
  if (n.type === 'drawing') return ' Drawing ';
  return `${n.type === 'callout' ? String(a.kind) : ''} ${(n.content ?? []).map((c) => words(c, doc)).join('')} `;
}
const read = (md: string) => letters(shown(tree(md)));

describe('no word is lost', () => {
  it('the study notes', () => {
    const dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'markdown-'));
    const lib = new Library(dir);
    try {
      fill(lib);
      const { notes } = lib.list({}, 'updated', 100);
      expect(notes.length).toBeGreaterThan(8);
      for (const { id, title } of notes) {
        const { doc } = lib.readNote(id);
        expect(read(writeMarkdown(doc, places)), title).toBe(letters(words(doc)));
      }
    } finally {
      lib.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
  });

  it('2,000 random notes, letter by letter, with every sign that means something', () => {
    const schema = getSchema(noteSchema());
    const wrong: string[] = [];
    for (let seed = 1; seed <= 2000; seed += 1) {
      const { doc } = randomNote(seed, ['f1', 'f2'], ['n1']);
      if (seed < 200) Node.fromJSON(schema, doc); // it is a note the editor could open
      const md = writeMarkdown(doc, places);
      const [got, want] = [read(md), letters(words(doc))];
      if (got !== want) wrong.push(`${seed}\n${JSON.stringify(doc)}\n${md}\n got ${got}\nwant ${want}`);
    }
    expect(wrong.length, wrong.sort((a, b) => a.length - b.length)[0]).toBe(0);
  }, 30_000);

  it('a very long line takes no longer than its length', () => {
    for (const s of ['*', '_', '`', '[', '[a]', '\\', '<', '&a', '| ', '=', '# ', ' ', 'a_b ']) {
      const began = performance.now();
      write(p(t(s.repeat(50_000), 'bold')), { type: 'codeBlock', content: [t(s.repeat(50_000))] });
      expect(performance.now() - began, JSON.stringify(s)).toBeLessThan(1000);
    }
  });
});

describe('how it reads', () => {
  it('marks', () => {
    expect(write(p(t('a '), t('Money Bill ', 'bold'), t('b', 'italic'), t(' c', 'strike')))).toBe('a **Money Bill** *b* ~~c~~\n'); // prettier-ignore
    expect(write(p(t('H'), t('2', 'subscript'), t('O and '), t('line', 'underline'), t(' '), t('हिंदी', 'highlight')))).toBe('H<sub>2</sub>O and <u>line</u> ==हिंदी==\n'); // prettier-ignore
    expect(write(p(t('bold', 'bold', 'highlight'), t(' both', 'highlight')))).toBe('==**bold** both==\n');
    expect(write(p(t('Q1.', 'bold'), t(' Consider')))).toBe('**Q1.** Consider\n');
    expect(write(p(t('Q1.', 'bold'), t('Consider')))).toBe('<b>Q1.</b>Consider\n');
    expect(write(p(t('x'), t('(a) 1', 'bold')))).toBe('x<b>(a) 1</b>\n');
    expect(write(p(t('a', 'bold'), t('b', 'italic')))).toBe('**a**<!-- -->*b*\n');
    expect(write(p(t('a `b`', 'code')))).toBe('`` a `b` ``\n');
    expect(write(p(t('red', { type: 'textStyle', attrs: { color: 'red', size: 20 } })))).toBe('<span style="color:red">red</span>\n'); // prettier-ignore
  });

  it('what is written with signs is read as such, whatever stands beside it', () => {
    const inner = ['a', 'Q1.', '(a) b', '"x"', 'क्\u200dषे', '.', '[a]', '1)', '-', '<b>', '_x_', 'a*'];
    const beside = ['', ' ', 'x', '.', '(', ')', 'क', '*', '-'];
    const kinds = [['bold', 'strong', '<b>'], ['italic', 'emphasis', '<i>'], ['strike', 'delete', '<s>']] as const; // prettier-ignore
    for (const [mark, kind, tag] of kinds)
      for (const words of inner)
        for (const before of beside)
          for (const after of beside) {
            const md = write(p(...(before ? [t(before)] : []), t(words, mark), ...(after ? [t(after)] : [])));
            const got = all(tree(md), kind).map(shown).join();
            if (!md.includes(tag) && got !== words) expect.fail(`${md} is read as ${mark}: ${got}`);
          }
  });

  it('plain words are left as they are', () => {
    const plain = 'See [Prelims 2019] in snake_case, Art. 110(1), a - b, 5 > 3 < 9 & more. 1.5% of "GDP".';
    expect(write(p(t(plain)))).toBe(`${plain}\n`);
  });

  it('a hidden answer, a callout, lists and tasks', () => {
    const item = (type: string, text: string, ...more: DocNode[]): DocNode => ({ type, attrs: { checked: text === 'done' }, content: [p(t(text)), ...more] }); // prettier-ignore
    const md = write(
      { type: 'details', content: [{ type: 'detailsSummary', content: [t('Who <signs>?')] }, { type: 'detailsContent', content: [p(t('The President'))] }] }, // prettier-ignore
      { type: 'callout', attrs: { kind: 'tip' }, content: [p(t('Remember'))] },
      { type: 'bulletList', content: [item('listItem', 'one', { type: 'orderedList', attrs: { start: 1 }, content: [item('listItem', 'inside')] }), item('listItem', 'two')] }, // prettier-ignore
      { type: 'taskList', content: [item('taskItem', 'done'), item('taskItem', 'open')] },
    );
    expect(md).toBe(
      [
        '<details>\n<summary>Who &lt;signs&gt;?</summary>\n\nThe President\n\n</details>',
        '> [!tip]\n> Remember',
        '- one\n  1. inside\n- two',
        '<!-- -->',
        '- [x] done\n- [ ] open\n',
      ].join('\n\n'),
    );
  });

  it('tables: plain ones as Markdown, merged ones as HTML', () => {
    const cell = (type: string, text: string, attrs = {}): DocNode => ({ type, attrs, content: [p(t(text))] });
    const row = (...content: DocNode[]): DocNode => ({ type: 'tableRow', content });
    expect(write({ type: 'table', content: [row(cell('tableHeader', 'a|b'), cell('tableHeader', 'c')), row(cell('tableCell', 'd'), cell('tableCell', 'e'))] })).toBe('| a\\|b | c |\n| --- | --- |\n| d | e |\n'); // prettier-ignore
    expect(write({ type: 'table', content: [row(cell('tableCell', 'd', { colspan: 2 }))] })).toBe('<table><tr><td colspan="2"><p>d</p></td></tr></table>\n'); // prettier-ignore
  });

  it('pictures, drawings, files and links lead to their places, and nothing is fetched', () => {
    const at = (type: string, attrs: object): DocNode => ({ type, attrs: attrs as Record<string, unknown> });
    expect(write(p(at('picture', { id: 'a1', caption: 'Two arms' })))).toBe('![Two arms](../_aven/files/a1.png)\n');
    expect(write(at('drawing', { height: 300, paper: 'grid', ink: [] }))).toBe('![Drawing](../_aven/files/drawing-x-1.svg)\n'); // prettier-ignore
    expect(write(p(at('noteLink', { id: 'Money Bill', title: 'Money Bill' })))).toBe('[Money Bill](<../भूगोल/Money Bill (2).md>)\n'); // prettier-ignore
    expect(write(p(at('noteLink', { id: 'gone', title: 'Old one' })))).toBe('Old one\n');
    const web = write(p(at('picture', { id: null, src: 'https://example.org/x.png', caption: '' })));
    expect(web).toBe('[picture on the web](https://example.org/x.png)\n');
    expect(write(p(t('Look!'), at('noteLink', { id: 'a', title: 'A' })))).toContain('Look!<!-- -->[A](');
    for (let seed = 1; seed < 300; seed += 1)
      for (const image of all(tree(writeMarkdown(randomNote(seed, ['f1']).doc, places)), 'image'))
        expect(image.url).toMatch(/^\.\.\/_aven\/files\//);
  });

  it('a head, and the comments at the end, each once', () => {
    const doc: NoteDoc = { type: 'doc', content: [p(t('fourteen', { type: 'comment', attrs: { id: 'c' } }), t(' days', { type: 'comment', attrs: { id: 'c' } }, 'bold'))] }; // prettier-ignore
    const at = new Date(2026, 11, 22, 14).getTime();
    const md = writeMarkdown(doc, {
      ...places,
      head: {
        title: 'Money # Bill',
        notebook: 'Polity',
        tags: ['polity/bills', 'revise'],
        createdAt: at,
        updatedAt: at,
      },
      comments: [
        { id: 'c', quote: 'fourteen days', text: 'Article 109\nnot 110', doneAt: null },
        { id: 'd', quote: 'gone', text: 'kept', doneAt: 5 },
      ],
    });
    expect(md).toBe(
      '# Money # Bill\n\nNotebook: Polity  \nTags: polity/bills, revise  \nWritten: 22 December 2026  \nChanged: 22 December 2026\n\n---\n\n' +
        'fourteen **days**<sup>[1]</sup>\n\n---\n\n## Comments\n\n1. “fourteen days”: Article 109  \n   not 110\n2. “gone”: kept (done)\n',
    );
  });
});

it('every kind a note can hold has a writer', () => {
  const schema = getSchema(noteSchema());
  // `Record<NodeName, …>` and `Record<MarkName, …>` do not compile with one missing; this holds the names against
  // the editor's own list.
  const source = readFileSync('src/shared/doc/types.ts', 'utf8');
  const named = (type: string) =>
    [
      ...source
        .slice(source.indexOf(`type ${type} =`))
        .split(';')[0]!
        .matchAll(/'(\w+)'/g),
    ]
      .map((m) => m[1])
      .sort();
  expect(named('NodeName')).toEqual(Object.keys(schema.nodes).sort());
  expect(named('MarkName')).toEqual(Object.keys(schema.marks).sort());
});

describe('a drawing as a picture', () => {
  it('has the colours of the White theme', () => {
    const css = readFileSync('src/app/styles/tokens.css', 'utf8');
    const token = (name: string) => new RegExp(`--out-${name}: (#[0-9a-f]+);`).exec(css)?.[1];
    expect([PAPER, LINES]).toEqual([token('paper'), token('border')]);
    for (const [name, colour] of Object.entries(PEN)) expect(colour).toBe(token(`pen-${name}`));
    for (const [name, colour] of Object.entries(HIGHLIGHTER)) expect(colour).toBe(token(`hl-${name}`));
  });
  it('bears anything', () => {
    for (const attrs of [undefined, {}, { height: 'x', ink: [null, { tool: 'pen' }, { pts: '%' }], paper: 7 }])
      expect(drawingSvg(attrs)).toMatch(/^<svg [\s\S]*<\/svg>\n$/);
  });
});
