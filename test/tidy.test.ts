import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DocNode } from '../src/shared/doc/types';
import { readBody } from '../src/shared/legacy/markdown';
import { readNoteFile } from '../src/shared/legacy/noteFile';
import { looksBroken, tidy } from '../src/shared/text/tidy';
import { letters, visible } from './words';

const show = (nodes: DocNode[], pad = ''): string =>
  nodes
    .map((n) => {
      if (n.type === 'text') return n.text;
      if (n.type === 'hardBreak') return ' ⏎ ';
      if (n.type === 'picture') return '[pic]';
      if (n.type === 'paragraph') return `${pad}${show(n.content ?? [])}\n`;
      if (n.type === 'listItem') {
        const [p, ...rest] = n.content ?? [];
        return `${pad}- ${show(p?.content ?? [])}\n${show(rest, `${pad}  `)}`;
      }
      return show(n.content ?? [], pad);
    })
    .join('');
const lines = (...t: string[]): DocNode[] => [
  {
    type: 'paragraph',
    content: t.flatMap((x, i) => [
      ...(i ? [{ type: 'hardBreak' } as DocNode] : []),
      ...(x ? [{ type: 'text', text: x } as DocNode] : []),
    ]),
  },
];

describe('tidy', () => {
  it('joins the lines a PDF broke and makes real bullets', () => {
    expect(
      show(
        tidy(
          lines(
            'Meaning of Rule of Law',
            '●',
            'The  powers  of  the  government  are  not  absolute  and  are  limited  by  a  body  of',
            'laws called the Constitution .',
            '●',
            'Thus,  the  government  has  to  subscribe  to  this  body  of  laws,  as  its  legitimacy',
            'depends on it . Hence,  it abhors absolutism .',
          ),
        ),
      ),
    ).toBe(
      'Meaning of Rule of Law\n- The powers of the government are not absolute and are limited by a body of laws called the Constitution.\n- Thus, the government has to subscribe to this body of laws, as its legitimacy depends on it. Hence, it abhors absolutism.\n',
    );
  });
  it('turns a drawn tree into nested bullets', () => {
    expect(
      show(
        tidy(
          lines(
            'UNIT 1',
            '│',
            '├── MODULE 1',
            '│   ├── Ushnisha ──► top',
            '│   │   ├── Kesariya',
            '│   │   └── Borobudur',
            '│   └── Aniconic',
            '│',
            '└── MODULE 2',
            '    └── Phase 1',
          ),
        ),
      ),
    ).toBe(
      'UNIT 1\n- MODULE 1\n  - Ushnisha ──► top\n    - Kesariya\n    - Borobudur\n  - Aniconic\n- MODULE 2\n  - Phase 1\n',
    );
  });
  it('leaves the options of a question on lines of their own', () => {
    const q = lines(
      'Which of the statements given above is/are correct?',
      '(a) I and II only',
      '(b) I and III only',
      '(c) II and III only',
      '(d) I, II and III',
    );
    expect(show(tidy(q)).trim().split('\n')).toHaveLength(5);
  });
  it('keeps short lines the writer broke on purpose', () => {
    expect(
      show(tidy(lines('Dal roti', 'Chai', 'Notebook')))
        .trim()
        .split('\n'),
    ).toEqual(['Dal roti', 'Chai', 'Notebook']);
  });
  it('mends a word cut by a hyphen, and keeps a real hyphen', () => {
    expect(
      show(
        tidy(
          lines(
            'The makers of the document wanted a strong centre and a consti-',
            'tutional balance between the Union and the States in a multi-',
            'party system.',
          ),
        ),
      ),
    ).toBe(
      'The makers of the document wanted a strong centre and a constitutional balance between the Union and the States in a multi-party system.\n',
    );
  });
  it('keeps bold and pictures', () => {
    const out = tidy([
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '• ' },
          { type: 'text', text: 'Stupa', marks: [{ type: 'bold' }] },
          { type: 'text', text: '  is  a  mound ' },
          { type: 'picture', attrs: { id: 'x' } },
        ],
      },
    ]);
    expect(JSON.stringify(out)).toContain('"marks":[{"type":"bold"}]');
    expect(show(out)).toBe('- Stupa is a mound [pic]\n');
  });
  it('does nothing to a clean note', () => {
    const clean = [{ type: 'paragraph', content: [{ type: 'text', text: 'One tidy line.' }] }];
    expect(looksBroken(clean)).toBe(false);
    expect(tidy(clean)).toEqual(clean);
  });
  it('a very long line takes no time', () => {
    const t = performance.now();
    tidy(lines('│   '.repeat(20000), ' '.repeat(50000), `${'a '.repeat(50000)}.`));
    looksBroken(lines('│ '.repeat(30000)));
    expect(performance.now() - t).toBeLessThan(600);
  });

  const dir = process.env.REAL_NOTES;
  if (dir && existsSync(dir))
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.md')))
      it(`${f.slice(0, 8)} keeps every letter`, () => {
        const doc = readBody(readNoteFile(readFileSync(`${dir}/${f}`, 'utf8')).body);
        const strip = (s: string) => letters(s);
        const out = tidy(doc.content as DocNode[]);
        expect(strip(visible({ type: 'doc', content: out }))).toBe(strip(visible(doc)));
      });
});

it('is broken on purpose', () => expect(1).toBe(2));
