/* Old notes with pen marks whose true words are known. The words are invented or general knowledge.
   The strokes are drawn as a hand draws them: not straight, not quite at the ends of the words. */
import type { WordBox } from '../../src/shared/ink/match';
import { packPoints, type Point } from '../../src/shared/ink/points';
import type { OldStroke } from '../../src/shared/legacy/strokes';

/** The same numbers each time for the same seed. */
export function dice(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const about = (mean: number, spread: number) =>
    mean + spread * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, about, below: (n: number) => Math.floor(next() * n) };
}

const SUBJECTS = [
  'The Finance Commission',
  'The Comptroller and Auditor General',
  'The Election Commission',
  'A Money Bill',
  'The Rajya Sabha',
  'The Governor of a state',
  'The Attorney General',
  'A joint sitting of both Houses',
  'The Inter-State Council',
  'The Public Accounts Committee',
];
const SAYS = [
  'is appointed by the President for a term of six years',
  'can be removed only in the manner laid down for a judge of the Supreme Court',
  'may be introduced only on the recommendation of the President',
  'submits its report to Parliament through the Ministry of Finance',
  'holds office during the pleasure of the President',
  'is mentioned in Part V of the Constitution',
  'has no power to amend the demands for grants',
  'was set up on the advice of the Sarkaria Commission in 1990',
  'decides how the net proceeds of taxes are shared between the Union and the states',
  'must have the support of not less than one hundred members',
];
const HINDI = [
  'राष्ट्रपति संघ की कार्यपालिका का प्रमुख होता है',
  'संसद के दो सदन हैं: लोक सभा और राज्य सभा',
  'धन विधेयक केवल लोक सभा में पेश किया जा सकता है',
  'वित्त आयोग का गठन हर पाँच वर्ष पर किया जाता है',
  'राज्यपाल की नियुक्ति राष्ट्रपति द्वारा की जाती है',
  'नियंत्रक एवं महालेखा परीक्षक लेखाओं की जाँच करता है',
];

export interface MadeNote {
  name: string;
  title: string;
  body: string;
}
export function madeNotes(pictures: [string, string]): MadeNote[] {
  const d = dice(11);
  const of = (all: string[]) => all[d.below(all.length)]!;
  const sentence = () => `${of(SUBJECTS)} ${of(SAYS)}`;
  const questions = Array.from({ length: 30 }, (_, i) =>
    [
      `**Q${i + 1}.** Consider the following statements:`,
      `1. ${sentence()}.`,
      `2. ${sentence()}${d.next() < 0.4 ? `, and it ${of(SAYS)}` : ''}.`,
      '',
      'Which of the statements given above is/are correct?',
      '(a) 1 only\n(b) 2 only\n(c) Both 1 and 2\n(d) Neither 1 nor 2',
      ...(i % 3 ? [] : ['', `- ==**Answer**==: (${'abcd'[d.below(4)]}). ${sentence()}. ${sentence()}.`]),
    ].join('\n'),
  ).join('\n\n');
  const table = (rows: number) =>
    ['| Body | What it does | Article |', '|---|---|---|']
      .concat(Array.from({ length: rows }, () => `| ${of(SUBJECTS)} | ${of(SAYS)} | ${280 + d.below(60)} |`))
      .join('\n');
  const mixed = [
    '# Bodies of the Constitution',
    `${sentence()}. ${sentence()}. ${sentence()}.`,
    table(5),
    `## From the class\n\n- ${sentence()}\n- ==**Slide**==: ${sentence()}\n  - ${sentence()}\n\n![The slide|60%](attachments/${pictures[0]}.png)`,
    `${sentence()}, while ${sentence()}. ${sentence()}.`,
    `### Remember\n\n${Array.from({ length: 8 }, () => `- ${sentence()}`).join('\n')}`,
    `![|180px](attachments/${pictures[1]}.png)`,
    table(7),
    `> [!tip] Order\n> ${sentence()}.`,
    Array.from({ length: 5 }, () => `${sentence()}. ${sentence()}; ${sentence()}.`).join('\n\n'),
  ].join('\n\n');
  const hindi = [
    '# संघ और राज्य',
    ...Array.from({ length: 9 }, (_, i) =>
      i % 3 === 2
        ? Array.from({ length: 5 }, () => `- ${of(HINDI)}`).join('\n')
        : Array.from({ length: 4 }, () => of(HINDI)).join('। '),
    ),
    '## अनुच्छेद',
    ...Array.from({ length: 6 }, () => `${of(HINDI)}। ${of(HINDI)}। ${of(HINDI)}।`),
  ].join('\n\n');
  return [
    { name: 'questions', title: 'Practice set: Polity', body: questions },
    { name: 'mixed', title: 'Constitutional bodies', body: mixed },
    { name: 'hindi', title: 'संघ और राज्य', body: hindi },
  ];
}

/** What a stroke was meant for: these words, or (a tick) the word it stands beside. */
export interface Truth {
  kind: 'underline' | 'highlight' | 'strike' | 'ring' | 'tick';
  from: number;
  to: number;
}

export const linesOf = (words: WordBox[]): WordBox[][] => {
  const out: WordBox[][] = [];
  for (const w of words) {
    const last = out.at(-1)?.at(-1);
    if (last && Math.abs(last.bottom - w.bottom) < 6 && w.left > last.left && w.left - last.right < 14)
      out.at(-1)!.push(w);
    else out.push([w]);
  }
  return out;
};

/** `n` strokes on a page whose words lie at these places. */
export function drawOn(words: WordBox[], n: number, seed: number): { strokes: OldStroke[]; truth: Truth[] } {
  const d = dice(seed);
  const all = linesOf(words.filter((w) => w.right - w.left > 3));
  const strokes: OldStroke[] = [];
  const truth: Truth[] = [];
  const used = new Set<number>();
  for (let tries = 0; strokes.length < n && tries < n * 60; tries += 1) {
    const at = d.below(all.length);
    if (used.has(at)) continue;
    const line = all[at]!;
    const roll = d.next();
    const kind: Truth['kind'] =
      roll < 0.52 ? 'underline' : roll < 0.78 ? 'highlight' : roll < 0.82 ? 'strike' : roll < 0.89 ? 'ring' : 'tick';
    const whole = (kind === 'underline' || kind === 'highlight') && d.next() < 0.3;
    const most = kind === 'ring' ? 2 : 7;
    const start = whole ? 0 : d.below(line.length);
    const end = whole ? line.length - 1 : Math.min(line.length - 1, start + d.below(most));
    const a = line[start]!;
    const b = line[end]!;
    const h = a.bottom - a.top;
    if (kind !== 'tick' && b.right - a.left < 24) continue;
    used.add(at);
    const pts: Point[] = [];
    const add = (x: number, y: number) => pts.push({ x, y, p: 0.5 });
    if (kind === 'tick') {
      // Beside the line: before its first word, or after its last.
      const first = line[0]!;
      const last = line[line.length - 1]!;
      const after = d.next() < 0.5;
      const x = after ? last.right + 6 + d.next() * 8 : first.left - 20 - d.next() * 5;
      const y = (first.top + first.bottom) / 2 + d.about(0, 2);
      for (const [i, j] of [[0, 0], [3, 4], [5, 7], [9, 0], [14, -8]] as const) add(x + i, y + j); // prettier-ignore
      const to = after ? last : first;
      truth.push({ kind, from: to.from, to: to.to });
    } else if (kind === 'ring') {
      const cx = (a.left + b.right) / 2;
      const cy = (a.top + a.bottom) / 2 + d.about(0, 1.5);
      const rx = (b.right - a.left) / 2 + 5 + d.next() * 4;
      const ry = h / 2 + 2 + d.next() * 3;
      for (let k = 0; k <= 22; k += 1) {
        const t = (k / 21) * 2 * Math.PI + 2;
        add(cx + rx * Math.cos(t) + d.about(0, 0.5), cy + ry * Math.sin(t) + d.about(0, 0.5));
      }
      truth.push({ kind, from: a.from, to: b.to });
    } else {
      const depth = kind === 'underline' ? d.about(1.07, 0.09) : kind === 'highlight' ? d.about(0.55, 0.1) : 0.52;
      const left = a.left + d.about(-1, 3);
      const right = b.right + d.about(1, 4);
      const lean = d.about(0, 1.2);
      const steps = Math.max(4, Math.round((right - left) / 18));
      for (let k = 0; k <= steps; k += 1)
        add(left + ((right - left) * k) / steps, a.top + h * depth + (lean * k) / steps + d.about(0, 0.6));
      truth.push({ kind, from: a.from, to: b.to });
    }
    const colour = (['red', 'red', 'blue', 'green'] as const)[d.below(4)]!;
    strokes.push(
      kind === 'highlight'
        ? { tool: 'highlighter', colour: d.next() < 0.7 ? 'yellow' : 'green', size: 2, pts: packPoints(pts, 10) }
        : { tool: 'pen', colour, size: 2, pts: packPoints(pts, 10) },
    );
  }
  return { strokes, truth };
}

/** A page whose lines and gaps are not those of any age: `by` is 1.06 for six per cent more. */
export const otherGaps = (age: { line: string; gap: number }, lineBy: number, gapBy: number): string => `
  .old-sheet .ProseMirror.ProseMirror { line-height: calc(${age.line} * ${lineBy}); }
  .old-sheet.old-sheet p { margin-bottom: ${age.gap * gapBy}px; }
  .old-sheet.old-sheet :is(li, td, th) > p { margin-bottom: 0; }`;
export const AGE_GAPS = {
  classic: { line: '1.52em', gap: 10 },
  clean: { line: '1.6em', gap: 12 },
  autumn: { line: '26px', gap: 16 },
} as const;
