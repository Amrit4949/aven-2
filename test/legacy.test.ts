import { describe, expect, it } from 'vitest';
import { readBody, splitRow } from '../src/shared/legacy/markdown';
import { readInline } from '../src/shared/legacy/inline';
import { readNoteFile } from '../src/shared/legacy/noteFile';
import { holds, letters, rawWords, visible } from '../src/shared/legacy/check';

const U = '12345678-1234-4234-8234-123456789abc';
const inl = (s: string) =>
  readInline(s)
    .map(
      (n) =>
        `${(n.marks ?? []).map((m) => (({ superscript: '^', subscript: '_' }) as Record<string, string>)[m.type] ?? m.type[0] + (m.attrs?.color ? `(${m.attrs.color})` : '')).join('')}${n.marks?.length ? ':' : ''}${n.text ?? `<${n.type}${n.attrs?.width ? ` ${n.attrs.width}%` : ''}>`}`,
    )
    .join(' + ');
const shape = (md: string): string => {
  // oxlint-disable-next-line typescript/no-explicit-any
  const w = (n: any): string =>
    n.type === 'text'
      ? JSON.stringify(n.text)
      : `${n.type}${n.attrs && Object.keys(n.attrs).length ? JSON.stringify(n.attrs) : ''}${n.content ? `(${n.content.map(w).join(',')})` : ''}`;
  return readBody(md).content.map(w).join(' | ');
};

describe('words', () => {
  const cases: [string, string][] = [
    ['a **b** c', 'a  + b:b +  c'],
    ['==**Term**==: x', 'bh(yellow):Term + : x'],
    ['=={green}ok== and =={blue}sky==', 'h(green):ok +  and  + h(blue):sky'],
    ['***both***', 'bi:both'],
    ['**a *b***', 'b:a  + bi:b'],
    ['*a **b***', 'i:a  + bi:b'],
    ['2 * 3 * 4', '2 * 3 * 4'],
    ['a == b == c', 'a == b == c'],
    ['snake_case_name', 'snake_case_name'],
    ['_it_', 'i:it'],
    ['x^^2^^ H^^{sub}2^^O', 'x + ^:2 +  H + _:2 + O'],
    ['a ^ b', 'a ^ b'],
    ['~~old~~ new', 's:old +  new'],
    ['`a * b` c', 'c:a * b +  c'],
    ['unclosed **bold', 'unclosed **bold'],
    ['==\\{green}x==', 'h(yellow):{green}x'],
    ['\\[Combinatorial] 5 \\* 4', '[Combinatorial] 5 * 4'],
    ['[t](https://a.b/c_(d))', 'l:t'],
    ['[t](javascript:alert(1))', '[t](javascript:alert(1))'],
    [`![|14%](attachments/${U}.png)`, '<picture 14%>'],
    ['![x](javascript:alert(1))', '![x](javascript:alert(1))'],
    ['![Lecture 4|60%](https://www.youtube.com/watch?v=abc)', 'l:Lecture 4'],
    ['![](https://youtu.be/abc)', 'l:https://youtu.be/abc'],
    ['![A chart](https://example.org/a.png)', '<picture>'],
    ['one\ntwo', 'one + <hardBreak> + two'],
    ['**a==b==c**', 'b:a + bh(yellow):b + b:c'],
    ['**overlap ==x** y==', 'b:overlap  + bh(yellow):x + h(yellow): y'],
  ];
  for (const [md, want] of cases) it(JSON.stringify(md), () => expect(inl(md)).toBe(want));
  it('links to notes', () => {
    expect(readInline('[[A \\| B#Part|label]]', { resolveNote: () => 'n1' })[0]!.type).toBe('noteLink');
    expect(readInline('[[Trees - The Hindu|GV]]')[0]!.attrs).toEqual({
      id: null,
      title: 'Trees - The Hindu',
      anchor: null,
      label: 'GV',
    });
  });
});

describe('blocks', () => {
  it('lists', () => {
    expect(shape('- a\n- b\n  - c\n- d')).toBe(
      'bulletList(listItem(paragraph("a")),listItem(paragraph("b"),bulletList(listItem(paragraph("c")))),listItem(paragraph("d")))',
    );
    expect(shape('3. a\n4. b\n   - c')).toBe(
      'orderedList{"start":3}(listItem(paragraph("a")),listItem(paragraph("b"),bulletList(listItem(paragraph("c")))))',
    );
    expect(shape('- [ ] a\n- [x] b')).toBe(
      'taskList(taskItem{"checked":false}(paragraph("a")),taskItem{"checked":true}(paragraph("b")))',
    );
    expect(shape('- a\n\n- b')).toBe('bulletList(listItem(paragraph("a")),listItem(paragraph("b")))');
    expect(shape('- a\n  more\n\n  next')).toBe(
      'bulletList(listItem(paragraph("a",hardBreak,"more"),paragraph("next")))',
    );
    expect(shape('- a\n\ntext')).toBe('bulletList(listItem(paragraph("a"))) | paragraph("text")');
    expect(shape('+ 5 marks')).toBe('paragraph("+ 5 marks")');
    expect(shape('- ')).toBe('bulletList(listItem(paragraph))');
  });
  it('quotes and callouts', () => {
    expect(shape('> a\n>\n> - b')).toBe('blockquote(paragraph("a"),bulletList(listItem(paragraph("b"))))');
    expect(shape('> [!tip] Remember\n> this')).toBe('callout{"kind":"tip"}(paragraph("Remember"),paragraph("this"))');
  });
  it('tables', () => {
    expect(splitRow('| a \\| b | `x | y` | [[T|l]] |')).toEqual(['a \\| b', '`x | y`', '[[T|l]]']);
    expect(shape('| A | B |\n| :---: | --- |\n| 1 | 2 |')).toBe(
      'table(tableRow(tableHeader{"align":"center"}(paragraph("A")),tableHeader(paragraph("B"))),tableRow(tableCell{"align":"center"}(paragraph("1")),tableCell(paragraph("2"))))',
    );
    expect(shape('| Answer: (a). |\n| :--- |')).toBe('table(tableRow(tableHeader(paragraph("Answer: (a)."))))');
    expect(shape('a | b')).toBe('paragraph("a | b")');
  });
  it('headings, rules, code', () => {
    expect(shape('# A\n#### D\n---\n```js\nx = 1\n\n  y\n```')).toBe(
      'heading{"level":1}("A") | heading{"level":3}("D") | horizontalRule | codeBlock{"language":"js"}("x = 1\\n\\n  y")',
    );
    expect(shape('text\n# Head\nmore')).toBe('paragraph("text") | heading{"level":1}("Head") | paragraph("more")');
  });
  it('an empty note', () => expect(shape('')).toBe('paragraph'));
});

describe('note files', () => {
  it('takes the Drive-only blocks out and checks the length', () => {
    const body = `- a\n- ![|14%](attachments/${U}.png)`;
    const f = readNoteFile(
      `---\naven: 1\nid: "n1"\ntags: ["#polity"]\npinned: true\nbodyLength: ${body.length}\n---\n${body}\n\n<!-- AVEN_MULTIMODAL_IMAGE_START id="${U}" -->\n> The slide says X\n> and Y\n<!-- AVEN_MULTIMODAL_IMAGE_END -->\n`,
    );
    expect(f.body).toBe(body);
    expect(f.lengthMatches).toBe(true);
    expect(f.meta).toMatchObject({ id: 'n1', tags: ['#polity'], pinned: true });
    expect(f.pictureTexts).toEqual([{ id: U, text: 'The slide says X\nand Y' }]);
  });
});

/* Random notes made of the old app's own pieces: whatever the mix, no word may go missing. */
describe('no word is ever lost', () => {
  let seed = 7;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const pick = <T>(a: T[]): T => a[rnd(a.length)] as T;
  const W = [
    'Polity',
    'भारत',
    'x',
    'संविधान',
    '42',
    'café',
    'Art.',
    '(a)',
    '----->',
    '●',
    '│',
    '├──',
    '→',
    'a_b',
    '5*3',
    '1.',
    '=',
    '==',
    '~',
    '^',
    '|',
    '\\',
    '`',
    '[',
    ']',
    '!',
    '<b>',
    '#',
    '{green}',
  ];
  const word = () => pick(W);
  const words = () => Array.from({ length: 1 + rnd(6) }, word).join(' ');
  const inlineBit = (): string =>
    pick([
      words,
      words,
      () => `**${words()}**`,
      () => `*${words()}*`,
      () => `==${words()}==`,
      () => `=={green}${words()}==`,
      () => `~~${words()}~~`,
      () => `\`${words()}\``,
      () => `^^${word()}^^`,
      () => `[[${pick(['Preamble', 'Union List'])}|${pick(['see', 'this'])}]]`,
      () => `[${pick(['link', 'the page'])}](https://e.in/a_b)`,
      () => `![|30%](attachments/${U}.png)`,
    ])();
  const line = () => Array.from({ length: 1 + rnd(4) }, inlineBit).join(pick([' ', '', ' ']));
  const block = (): string =>
    pick([
      line,
      line,
      () => `${line()}\n${line()}`,
      () => `# ${line()}`,
      () => `- ${line()}\n  - ${line()}\n- [ ] ${line()}`,
      () => `> ${line()}\n> ${line()}`,
      () => `> [!note] ${line()}\n> ${line()}`,
      () =>
        `| ${pick(['A', 'B'])} | ${pick(['C', 'D'])} |\n| --- | :---: |\n| ${words().replace(/[|\\`[\]!]/g, '')} | ${pick(['1', '2'])} |`,
      () => `\`\`\`\n${words()}\n\n${words()}\n\`\`\``,
      () => '---',
    ])();
  it('3000 random notes', () => {
    let bad = 0;
    const show: string[] = [];
    for (let n = 0; n < 3000; n += 1) {
      const md = Array.from({ length: 1 + rnd(6) }, block).join(pick(['\n\n', '\n\n', '\n']));
      const got = letters(visible(readBody(md)));
      const want = letters(rawWords(md));
      if (!holds(got, want)) {
        bad += 1;
        if (show.length < 4) show.push(`${JSON.stringify(md)}\n   got  ${got}\n   want ${want}`);
      }
    }
    expect(bad, show.join('\n')).toBe(0);
  });
  it('a very long line is read in a straight line of time', () => {
    for (const s of ['*', '`', '[', '==', '![', '\\', '_a', '|', '[[', '[a](', '` ``', '> ', '**a ', '- a\n']) {
      const t = performance.now();
      readBody(s.repeat(40000));
      expect(performance.now() - t, JSON.stringify(s)).toBeLessThan(1500);
    }
  });
});
