/* Why did the old pen marks of a note not find their words surely? Numbers for whoever mends the matching, and
   nothing of the note: no word, title, id, path or day. Used by test/app/realInk.mjs. */
import type { DocNode, NoteDoc } from '../../src/shared/doc/types';
import { boundsOf, readStroke, shapeOf, type WordBox } from '../../src/shared/ink/match';
import { unpackPoints } from '../../src/shared/ink/points';
import { RULES, settle, Trial, type Laid, type OldMark } from '../../src/shared/ink/settle';
import type { OldStroke } from '../../src/shared/legacy/strokes';

export type LaidPage = Laid & { height: number };
type Shape = 'line' | 'loop' | null;

const at = (n: number, digits = 0) => String(Number(n.toFixed(digits)));
const mean = (all: number[]) => (all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0);
/** The least, the values at 10, 25, 50, 75 and 90 of 100, and the most. */
function spread(all: number[], digits = 1): string {
  if (!all.length) return 'none';
  const s = [...all].sort((a, b) => a - b);
  return [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((q) => at(s[Math.round(q * (s.length - 1))]!, digits)).join(' ');
}

export const marksOf = (strokes: OldStroke[]): OldMark[] =>
  strokes.map((s) => ({ tool: s.tool, pts: unpackPoints(s.pts, 10) }));

const heights = Array.from({ length: 81 }, (_, i) => i * 2 - 80);

/** Blocks and signs of the note, counted. */
export function noteNumbers(doc: NoteDoc, body: string): string[] {
  const kinds: Record<string, number> = {};
  const see = (n: DocNode, inside = '') => {
    const empty = n.type === 'paragraph' && !n.content?.length ? 'empty ' : '';
    const key = `${empty}${n.type}${inside}`;
    if (n.type !== 'text' && n.type !== 'doc') kinds[key] = (kinds[key] ?? 0) + 1;
    const own = ['tableCell', 'tableHeader'].includes(n.type) ? ' in cells' : n.type === 'listItem' ? ' in lists' : inside; // prettier-ignore
    n.content?.forEach((c) => see(c, own));
  };
  see(doc);
  const count = (re: RegExp) => body.match(re)?.length ?? 0;
  return [
    `  blocks: ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    `  signs: ${body.length} in all, Hindi ${count(/\p{Script=Devanagari}/gu)}, arrows and signs ${count(/[\u2010-\u2bff]/g)}, emoji ${count(/\p{Extended_Pictographic}/gu)}, spaces in a row ${count(/ {2,}(?=\S)/g)}, spaces at the end of a line ${count(/ +$/gm)}, two empty lines or more ${count(/\n[ \t]*\n[ \t]*\n/g)}, <br> ${count(/<br/gi)}, hard spaces ${count(/\u00a0/g)}`,
  ]; // prettier-ignore
}

interface Hand {
  kind: string;
  depth: number;
  left: number;
  right: number;
}
/** How one stroke lies on the words it was read for: its height on the line, and px past the first and last word. */
function hand(m: OldMark, d: number, shape: Shape, words: WordBox[], em: number): Hand {
  const pts = m.pts.map((p) => ({ ...p, y: p.y + d }));
  const b = boundsOf(pts);
  const near = words.filter((w) => w.bottom > b.top - em * 1.7 && w.top < b.bottom + em * 1.7);
  const read = readStroke(m.tool, pts, near, em, shape);
  if (!read) return { kind: shape ?? 'free', depth: 0, left: 0, right: 0 };
  const [first, last] = [read.hit[0]!, read.hit.at(-1)!];
  const y = shape === 'loop' ? (b.top + b.bottom) / 2 : pts.reduce((s, p) => s + p.y, 0) / pts.length;
  return {
    kind: read.kind,
    depth: (y - first.top) / (first.bottom - first.top),
    left: first.left - b.left,
    right: b.right - last.right,
  };
}
const how = (hands: Hand[], name: string): string[] =>
  ['underline', 'highlight', 'strike', 'ring'].flatMap((kind) => {
    const some = hands.filter((h) => h.kind === kind);
    if (!some.length) return [];
    return `  ${name}, ${kind} ${some.length}: height on the line ${spread(some.map((h) => h.depth), 2)}; past the first word ${spread(some.map((h) => h.left))}; past the last ${spread(some.map((h) => h.right))}`; // prettier-ignore
  });

/** The best single shift for a whole page, also if the strokes are first drawn apart or together by `scale`. */
function flat(marks: OldMark[], laid: Laid, reach: number, scale = 1, across = 0) {
  const some = marks.map((m) => ({ ...m, pts: m.pts.map((p) => ({ ...p, x: p.x + across, y: p.y * scale })) }));
  const t = new Trial(laid, some, heights.filter((h) => Math.abs(h) <= reach), RULES); // prettier-ignore
  let best = { d: 0, score: -1, placed: 0 };
  t.heights.forEach((d, k) => {
    const score = mean(t.looks.map((l) => l[k]!.score));
    if (score > best.score) best = { d, score, placed: t.looks.filter((l) => l[k]!.on).length };
  });
  return best;
}
export const flatly = (f: ReturnType<typeof flat>) => `${at(f.score, 2)} (${f.placed} on words, moved ${f.d})`;
export const flatOn = (strokes: OldStroke[], laid: Laid) => flat(marksOf(strokes), laid, 8);
/** How well a layout does that was only guessed: lines and loops that are certain on it, and its best bent page. */
export function guessed(strokes: OldStroke[], laid: Laid): { told: number; bent: number } {
  const marks = marksOf(strokes);
  return { told: settle(marks, [laid]).told, bent: new Trial(laid, marks, heights, RULES).best / marks.length };
}

/** What the strokes are by themselves. */
export function strokeNumbers(strokes: OldStroke[], em: number): string[] {
  const marks = marksOf(strokes);
  const kinds: Record<string, number> = {};
  marks.forEach((m) => {
    const key = `${m.tool} ${shapeOf(m.tool, m.pts, em) ?? 'free'}`;
    kinds[key] = (kinds[key] ?? 0) + 1;
  });
  const lines = marks.filter((m) => shapeOf(m.tool, m.pts, em) === 'line');
  const b = lines.map((m) => boundsOf(m.pts));
  const slant = lines.map((m) => {
    const [first, last] = [m.pts[0]!, m.pts.at(-1)!];
    return first.x < last.x ? last.y - first.y : first.y - last.y;
  });
  const all = marks.map((m) => boundsOf(m.pts));
  return [
    `  strokes: ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}; from ${at(Math.min(...all.map((x) => x.top)))} to ${at(Math.max(...all.map((x) => x.bottom)))} down, ${at(Math.min(...all.map((x) => x.left)))} to ${at(Math.max(...all.map((x) => x.right)))} across`,
    `  their lines: long ${spread(b.map((x) => x.width), 0)}; high ${spread(b.map((x) => x.height))}; end lower than they begin ${spread(slant)}; points ${spread(lines.map((m) => m.pts.length), 0)}`,
  ]; // prettier-ignore
}

/** How well the strokes fit one layout, in the ways that tell what is not as it was. */
export function layoutNumbers(strokes: OldStroke[], laid: LaidPage, name: string): string {
  const marks = marksOf(strokes);
  const t = new Trial(laid, marks, heights, RULES);
  let scaled = { scale: 1, ...flat(marks, laid, 8) };
  for (let scale = 0.88; scale < 1.125; scale += 0.01) {
    const f = flat(marks, laid, 40, scale);
    if (f.score > scaled.score + 0.005) scaled = { scale, ...f };
  }
  const on = t.path.reduce((sum, k, g) => sum + t.groups[g]!.filter((i) => t.looks[i]![k]!.on).length, 0);
  return `  ${name}: ${laid.height} high; as they lie ${flatly(flat(marks, laid, 0))}; one shift ${flatly(flat(marks, laid, 8))}, up to 80 ${flatly(flat(marks, laid, 80))}; drawn apart by ${at(scaled.scale, 2)} ${flatly(scaled)}; bent ${at(t.best / marks.length, 2)} (${on} on words)`; // prettier-ignore
}

/** The way that was found for a page: each group with its place and its shift, and how sure its strokes are. */
export function pathNumbers(strokes: OldStroke[], layouts: Laid[]): string[] {
  const marks = marksOf(strokes);
  const found = settle(marks, layouts);
  const laid = layouts[found.layout]!;
  const trials = layouts.map((l) => new Trial(l, marks, heights, RULES));
  const t = trials[found.layout]!;
  const lies = t.lies();
  /** How much worse the page would be with this stroke on other words. */
  const margin = (i: number) => {
    const { on } = lies[i]!.look;
    return on ? at(t.best - Math.max(...trials.map((o) => o.without(i, on))), 1) : '-';
  };
  const groups = t.groups.map((g) => {
    const top = Math.min(...g.map((i) => boundsOf(marks[i]!.pts).top));
    const each = g.map((i) => `${margin(i)}${found.certain[i] ? '+' : ''}`).join(' ');
    return `${at(top)}: ${g.length} moved ${lies[g[0]!]!.d} ${at(mean(g.map((i) => lies[i]!.look.score)), 2)} (${each})`;
  });
  const bent = marks.map((m, i) => hand(m, lies[i]!.d, t.shape[i]!, laid.words, laid.em));
  const still = marks.map((m, i) => hand(m, 0, t.shape[i]!, laid.words, laid.em));
  const across = [-20, -15, -10, -5, 0, 5, 10, 15, 20].map((x) => {
    const some = marks.map((m, i) => ({ ...m, pts: m.pts.map((p) => ({ ...p, x: p.x + x, y: p.y + lies[i]!.d })) }));
    return `${x} ${at(flat(some, laid, 0).score, 2)}`;
  });
  return [
    `  groups from top to bottom, strokes, shift, score (each: how much worse on other words, + is certain): ${groups.join('; ')}`,
    `  moved across, on that path: ${across.join(', ')}`,
    ...how(bent, 'on that path'),
    ...how(still, 'not moved'),
    ...(marks.length > 60
      ? []
      : [
          `  one by one (kind, moved, height on the line, past the first word, past the last, score): ${bent.map((h, i) => `${h.kind} ${lies[i]!.d} ${at(h.depth, 2)} ${at(h.left)} ${at(h.right)} ${at(lies[i]!.look.score, 2)}`).join('; ')}`,
        ]),
  ];
}
