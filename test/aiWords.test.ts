/* What is sent to the helper, and how its answers become blocks of a note. */

import { describe, expect, it } from 'vitest';
import { questionsBegun, questionsDoc, readAnswer } from '../src/shared/ai/answer';
import { carries, readable, toMarkdown } from '../src/shared/ai/send';
import { sameShape } from '../src/shared/ai/shape';
import { letters, holds, visible } from '../src/shared/legacy/check';
import { readBody } from '../src/shared/legacy/markdown';
import type { DocMark, DocNode, NoteDoc } from '../src/shared/doc/types';

const text = (t: string, ...marks: DocMark[]): DocNode => ({
  type: 'text',
  text: t,
  ...(marks.length ? { marks } : {}),
});
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const doc = (...content: DocNode[]): NoteDoc => ({ type: 'doc', content });
const answer = (bid: string, line: string, ...body: DocNode[]): DocNode => ({
  type: 'details',
  attrs: { bid },
  content: [
    { type: 'detailsSummary', content: [text(line)] },
    { type: 'detailsContent', content: body },
  ],
});
const none = () => false;

/** The kinds of the owner's notes: every one of these an answer can carry. */
const OWN = `# Polity

The **Constitution** was adopted in ==1949==, =={green}not== =={blue}1950==. It has *22 parts*, ~~25~~, H^^{sub}2^^O, x^^2^^ and \`code\`.

- ==**Term**==: meaning
- A----->B
  - nested **point**
  - second

1. first
2. second

- [ ] to do
- [x] done

> a quote

> [!tip]
> keep this

| Head | Other |
| --- | --- |
| cell | a \\| b |

***

\`\`\`
├── tree
\`\`\`

संविधान का अनुच्छेद ३६८ ज्ञान`;

describe('what is sent', () => {
  it('is the Markdown that reads back as the same note', () => {
    const note = readBody(OWN);
    expect(sameShape(readBody(toMarkdown(note)), note)).toBe(true);
    expect(carries(note)).toBe(true);
  });

  it('keeps signs that are letters as letters', () => {
    const odd = doc(
      p(text('2 * 3 == 6 and a_b, _start, [x](y) [[z]] \\ ` ~~ ^^')),
      p(text('- not a list')),
      p(text('1. not a number')),
      p(text('# not a heading')),
      p(text('> not a quote')),
      p(text('---')),
      p(text('| not a table |')),
    );
    expect(sameShape(readBody(toMarkdown(odd)), odd)).toBe(true);
  });

  it('holds no comment, address, pen mark, colour, file, drawing or picture, only the words one reads', () => {
    const note = doc(
      p(
        text('Commented', { type: 'comment', attrs: { id: 'c1' } }),
        text(' linked', { type: 'link', attrs: { href: 'https://example.org/private' } }),
        text(' ringed', { type: 'ring', attrs: { color: 'red' } }),
        text(' red', { type: 'textStyle', attrs: { color: 'red' } }),
        { type: 'noteLink', attrs: { id: 'n1', title: 'Other note', label: null, anchor: 'secret heading' } },
      ),
      p({ type: 'picture', attrs: { id: 'f1', caption: 'A caption', src: 'https://example.org/p.png' } }),
      p({ type: 'picture', attrs: { id: null, caption: '', src: 'https://example.org/q.png' } }),
      p({ type: 'attachment', attrs: { id: 'f2', name: 'Secret.pdf' } }),
      p({ type: 'recording', attrs: { id: 'f3', name: 'Voice' } }),
      { type: 'drawing', attrs: { strokes: [] } },
    );
    const sent = toMarkdown(readable(note, none).doc);
    expect(sent).toBe('Commented linked ringed redOther note\n\nA caption');
  });

  it('never runs a caption into the word or the caption beside it, and no two words together', () => {
    const picture = (caption: string): DocNode => ({ type: 'picture', attrs: { id: 'f', caption } });
    const gone = (type: string): DocNode => ({ type, attrs: { id: 'g', name: 'x.pdf' } });
    const note = doc(
      p(picture('one'), picture('two'), picture('three'), text('after')),
      p(text('before'), picture('four')),
      p(text('left'), picture(''), text('right')),
      p(text('file'), gone('attachment'), gone('recording'), text('next')),
      p(text('bold', { type: 'bold' }), picture(''), text('plain')),
    );
    expect(toMarkdown(readable(note, none).doc)).toBe(
      'one two three after\n\nbefore four\n\nleft right\n\nfile next\n\n**bold** plain',
    );
  });

  it('adds no space where there is one, at the ends of a line, or beside a picture with no words', () => {
    const picture = (caption: string): DocNode => ({ type: 'picture', attrs: { id: 'f', caption } });
    const note = doc(
      p(picture('alone')),
      p(picture('')),
      p(text('one '), picture('two'), text(' three')),
      p(picture(''), text('start'), picture('')),
      p(text('line'), { type: 'hardBreak' }, picture('under'), { type: 'hardBreak' }, text('next')),
    );
    expect(toMarkdown(readable(note, none).doc)).toBe('alone\n\none two three\n\nstart\n\nline\nunder\nnext');
  });

  it('leaves out the hidden part of an answer that is closed, and counts it', () => {
    const note = doc(answer('a', 'What is 368?', p(text('Amendment'))), answer('b', 'Open one', p(text('Seen'))));
    const closed = readable(note, (bid) => bid === 'a');
    expect(toMarkdown(closed.doc)).toBe('What is 368?\n\nOpen one\n\nSeen');
    expect(closed.hidden).toBe(1);
    expect(toMarkdown(readable(note, () => true).doc)).toBe('What is 368?\n\nOpen one');
  });

  it('an answer may not take the place of what it could not carry', () => {
    const not: DocNode[] = [
      p(text('x', { type: 'comment', attrs: { id: 'c' } })),
      p(text('x', { type: 'underline' })),
      p(text('x', { type: 'textStyle', attrs: { fontSize: '20px' } })),
      p(text('x', { type: 'link', attrs: { href: 'https://example.org' } })),
      p(text('x', { type: 'ink', attrs: { strokes: [] } })),
      p({ type: 'picture', attrs: { id: 'f', caption: 'c' } }),
      p({ type: 'noteLink', attrs: { id: 'n', title: 't' } }),
      { type: 'drawing', attrs: {} },
      answer('a', 'q', p(text('a'))),
      p(text('    indented like a tree')),
      {
        type: 'table',
        content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(text('no head'))] }] }],
      },
    ];
    for (const part of not) expect(carries(doc(p(text('before')), part)), JSON.stringify(part)).toBe(false);
  });
});

describe('an answer', () => {
  it('becomes headings, lists, tables and highlights', () => {
    const made = readAnswer('## Explain\n\n- ==**Term**==: meaning\n\n| a | b |\n| - | - |\n| 1 | 2 |');
    expect(made.content.map((n) => n.type)).toEqual(['heading', 'bulletList', 'table']);
  });

  it('loses a fence round the whole of it, and nothing else', () => {
    expect(readAnswer('```markdown\n# A\n```')).toEqual(readBody('# A'));
    expect(readAnswer('```\nA\n```')).toEqual(readBody('A'));
  });

  it('keeps what is odd as plain words: no tag runs, no picture is made, nothing is linked', () => {
    const made = readAnswer(
      '<script>alert(1)</script>\n\n![a picture](https://example.org/x.png)\n\n![](attachments/00000000-0000-4000-8000-000000000001.png) [[Another]] <img src=x onerror=y>',
    );
    const all = JSON.stringify(made);
    expect(all).not.toContain('"type":"picture"');
    expect(all).not.toContain('"type":"noteLink"');
    expect(visible(made)).toContain('<script>alert(1)</script>');
    expect(visible(made)).toContain('a picture https://example.org/x.png');
    expect(visible(made)).toContain('<img src=x onerror=y>');
  });

  it('of questions becomes hidden answers with no letter lost', () => {
    const prelims = [
      {
        question: 'Consider the statements:\n1. Article 368 amends.\n2. It was added in 1951.\nWhich is right?',
        options: ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'],
        right: 1,
        reason: 'The text says **Article 368** is about amendment.',
      },
      {
        question: 'प्रश्न: संविधान कब अपनाया गया?',
        options: ['१९४७', '१९४९', '१९५०', '१९५२'],
        right: 2,
        reason: 'पाठ में लिखा है।',
      },
    ];
    const mains = [
      {
        question: 'Discuss the amending power.',
        answer: '- **Basic structure**\n- 1973',
        reason: 'The text gives both.',
      },
    ];
    for (const list of [prelims, mains]) {
      const made = questionsDoc(JSON.stringify(list))!;
      const words = list.flatMap((q) =>
        Object.values(q)
          .flat()
          .filter((v) => typeof v === 'string'),
      );
      for (const each of words) expect(holds(letters(visible(made)), letters(each as string)), String(each)).toBe(true);
    }
    const made = questionsDoc(JSON.stringify(prelims))!;
    expect(made.content.map((n) => n.type)).toEqual([
      'paragraph',
      'paragraph',
      'details',
      'paragraph',
      'paragraph',
      'details',
    ]);
    expect(visible(made.content[2]!)).toContain('(a) 1 only');
    const [line] = questionsDoc(JSON.stringify(mains))!.content[0]!.content!;
    expect(line!.content!.every((n) => n.type === 'text')).toBe(true);
  });

  it('that is not a list of questions stays as it came', () => {
    for (const not of ['', 'Sorry, no.', '{}', '[]', '[{"q":1}]', '[{"question":""}]'])
      expect(questionsDoc(not)).toBeNull();
    expect(questionsDoc('{"questions":[{"question":"Why?"}]}')).not.toBeNull();
    expect(questionsBegun('[{"question":"a","options":[]},{"question"')).toBe(1);
    expect(questionsBegun('[{"question": "a"},{"question" : "b')).toBe(2);
  });
});
