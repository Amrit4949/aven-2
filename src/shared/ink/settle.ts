/* Where did the old pen marks lie? An old stroke is only a place on a page. The page is laid out again in
   each way the old app had, and the strokes are laid over it. If the layout is not quite the old one, words
   stand a little higher or lower than they did, more so further down. So the strokes are taken in groups
   from top to bottom, and each group may move up or down a little from the one before it.

   The danger is a whole line: in dense text the line above looks nearly as good, and a note that was written in
   after its marks has all that follows a line further down. So each stroke is asked by itself: how much worse is
   the best page on which it lies on other words? Only strokes with a clear answer are put on words. The others
   are shown on a picture of the old page. */

import { boundsOf, readStroke, shapeOf, type Bounds, type WordBox } from './match';
import type { Point } from './points';

export interface OldMark {
  tool: 'pen' | 'highlighter';
  /** In px of the old sheet, from its top left corner. */
  pts: Point[];
}
export type Box = Pick<Bounds, 'left' | 'right' | 'top' | 'bottom'>;
/** The note laid out in one way. */
export interface Laid {
  words: WordBox[];
  pictures: Box[];
  /** Text size and height of a line, in px. */
  em: number;
  line: number;
}
export interface Settled {
  /** Which of the layouts fits best. */
  layout: number;
  /** How far each stroke is moved down before it is read. */
  shifts: number[];
  /** For each stroke, whether it surely belongs there. */
  certain: boolean[];
  /** Enough of them are certain to put these on their words. */
  sure: boolean;
  /** Numbers only, for the report and the tests. */
  score: number;
  /** Lines and loops that do not lie on a picture; how many found words, and how many of these are certain. */
  smart: number;
  placed: number;
  told: number;
}

/* Chosen on made-up pages with strokes like those of a real hand (test/fixtures/oldHand.ts): the three layouts; lines
   and gaps up to 6 % off; other widths, letters, lists and tables; and notes with 1 to 5 lines written in after the
   marks. Tried on 765 new ones: 254 were called sure, and 99.1, 99.4, 98.7 and 98.8 of 100 of their certain strokes
   were right. The hand itself misses by that much: laid on the very page they were drawn on, 97 of 100 of all
   strokes are read as the words that were meant. The bar before this one looked at the whole page at once. It was
   sure of notes that were written in later with 89 of 100 right. */
export const RULES = {
  /** Strokes further apart than this many ems are not of one group, and no group is taller than `tall`. */
  gap: 2,
  tall: 5,
  /** How far a group may be moved, in px, and in what steps. */
  reach: 80,
  step: 2,
  /** What one px of difference between two groups costs, and what one px costs at the start beyond `start`. */
  bend: 0.02,
  start: 8,
  startBend: 0.02,
  /** No difference between two groups costs more: a line may have been written in between them. */
  jump: 0.6,
  /** A stroke is certain if every page on which it lies on other words is worse by this much, ... */
  margin: 0.7,
  /** ... and the lines and loops next to it, this many on each side, lie this well. */
  beside: 3,
  around: 0.75,
  /** So is one between two certain strokes that were moved alike, to this many px. */
  alike: 2,
  /** A page is sure if this part of its lines and loops is certain, and at least so many. */
  part: 0.6,
  least: 4,
};
export type Rules = typeof RULES;

interface Look {
  score: number;
  /** The words it lies on; null for a stroke that means nothing here. */
  on: [number, number] | null;
}

/** How well one stroke lies on this page when it is moved to these points. */
function lookAt(tool: OldMark['tool'], pts: Point[], shape: 'line' | 'loop' | null, near: WordBox[], em: number): Look {
  const b = boundsOf(pts);
  const read = readStroke(tool, pts, near, em, shape);
  if (read) {
    const first = read.hit[0]!;
    const last = read.hit[read.hit.length - 1]!;
    // A line begins and ends where words do. This tells one line of text from the next better than its height.
    const slack = read.kind === 'ring' ? 0.8 : 0.35;
    const end = (by: number) => Math.min(1, Math.max(0, Math.abs(by) / em - slack));
    const ends = (end(first.left - b.left) + end(b.right - last.right)) * 0.25;
    const height = Math.min(0.5, 0.6 * read.off);
    return {
      score: Math.max(0, 1 - ends - height - (read.kind === 'strike' ? 0.15 : 0)),
      on: [first.from, last.to],
    };
  }
  // Nothing that can be read: a tick or an arrow beside a word is good, handwriting over words is not.
  const through = pts.filter((p) =>
    near.some((w) => {
      const h = w.bottom - w.top;
      return p.x > w.left && p.x < w.right && p.y > w.top + h * 0.3 && p.y < w.bottom - h * 0.3;
    }),
  ).length;
  if (through > pts.length * 0.25) return { score: 0, on: null };
  let least = Infinity;
  for (const w of near)
    least = Math.min(
      least,
      Math.hypot(Math.max(w.left - b.right, 0, b.left - w.right), Math.max(w.top - b.bottom, 0, b.top - w.bottom)),
    );
  const score = Math.max(0, 1 - least / (em * 1.5));
  return { score: shape ? score * 0.5 : score, on: null }; // a line that lies under nothing is no good sign
}

export const isOn = (box: Box, b: Box): boolean => {
  const x = (b.left + b.right) / 2;
  const y = (b.top + b.bottom) / 2;
  return x > box.left && x < box.right && y > box.top && y < box.bottom;
};
const sameWords = (a: [number, number] | null, b: [number, number] | null) =>
  a === b || (a !== null && b !== null && a[0] < b[1] && b[0] < a[1]);

/** Strokes from top to bottom, in groups. */
export function groupsOf(bounds: Bounds[], em: number, rules: Rules = RULES): number[][] {
  const order = bounds.map((_, i) => i).sort((a, b) => bounds[a]!.top - bounds[b]!.top || a - b);
  const groups: number[][] = [];
  let top = 0;
  let bottom = -Infinity;
  for (const i of order) {
    const b = bounds[i]!;
    if (b.top - bottom > em * rules.gap || b.bottom - top > em * rules.tall) {
      groups.push([]);
      top = b.top;
      bottom = b.bottom;
    }
    groups[groups.length - 1]!.push(i);
    bottom = Math.max(bottom, b.bottom);
  }
  return groups;
}

/** One layout with every stroke tried at every height. */
export class Trial {
  readonly looks: Look[][];
  readonly onPicture: boolean[][];
  readonly groups: number[][];
  readonly shape: ('line' | 'loop' | null)[];
  /** For each group and height: the best sum from the first group to here, and from here to the last. */
  private readonly down: number[][] = [];
  private readonly up: number[][] = [];
  private readonly own: number[][];
  readonly path: number[] = [];
  readonly best: number;

  constructor(
    readonly laid: Laid,
    marks: OldMark[],
    readonly heights: number[],
    private readonly rules: Rules,
  ) {
    const { em, words, pictures } = laid;
    const bounds = marks.map((m) => boundsOf(m.pts));
    // A scribble may have tens of thousands of points. Its shape is read from all, its place from some hundreds.
    const thin = marks.map(({ pts }) => {
      const every = Math.ceil(pts.length / 300);
      return every > 1 ? pts.filter((_, n) => n % every === 0 || n === pts.length - 1) : pts;
    });
    this.shape = marks.map((m) => shapeOf(m.tool, m.pts, em));
    // Words by height, so that a stroke is held only against those near it.
    const band = 100;
    const bands = new Map<number, number[]>();
    words.forEach((w, i) => {
      for (let k = Math.floor(w.top / band); k <= Math.floor(w.bottom / band); k += 1)
        bands.set(k, [...(bands.get(k) ?? []), i]);
    });
    this.onPicture = [];
    this.looks = marks.map((m, i) => {
      const b = bounds[i]!;
      const from = b.top - rules.reach - em * 2;
      const to = b.bottom + rules.reach + em * 2;
      const some = new Set<number>();
      for (let k = Math.floor(from / band); k <= Math.floor(to / band); k += 1)
        for (const w of bands.get(k) ?? []) some.add(w);
      const near = [...some].sort((x, y) => x - y).map((x) => words[x]!);
      const over: boolean[] = [];
      const looks = heights.map((d): Look => {
        const box = { left: b.left, right: b.right, top: b.top + d, bottom: b.bottom + d };
        // A mark on a picture says nothing about where the words are.
        over.push(pictures.some((p) => isOn(p, box)));
        if (over[over.length - 1]) return { score: 0.6, on: null };
        const close = near.filter((w) => w.bottom > box.top - em * 1.7 && w.top < box.bottom + em * 1.7);
        const pts = thin[i]!.map((p) => ({ ...p, y: p.y + d }));
        return lookAt(m.tool, pts, this.shape[i]!, close, em);
      });
      this.onPicture.push(over);
      return looks;
    });
    this.groups = groupsOf(bounds, em, rules);
    this.own = this.groups.map((g) => heights.map((_, k) => g.reduce((sum, i) => sum + this.looks[i]![k]!.score, 0)));
    const bend = (a: number, b: number) => Math.min(rules.jump, rules.bend * Math.abs(heights[a]! - heights[b]!));
    const start = heights.map((d) => -rules.startBend * Math.max(0, Math.abs(d) - rules.start));
    const { own } = this;
    own.forEach((row, g) => {
      const above = this.down[g - 1];
      this.down.push(
        row.map((s, k) => s + (above ? Math.max(...above.map((v, j) => v - bend(j, k))) : (start[k] as number))),
      );
    });
    for (let g = own.length - 1; g >= 0; g -= 1) {
      const below = this.up[0];
      this.up.unshift(own[g]!.map((s, k) => s + (below ? Math.max(...below.map((v, j) => v - bend(j, k))) : 0)));
    }
    this.path = this.trace();
    this.best = Math.max(...(this.down[this.down.length - 1] ?? [0]));
  }

  /** The best path, read back from the last group. */
  private trace(): number[] {
    const { bend, jump } = this.rules;
    const path: number[] = [];
    for (let g = this.groups.length - 1; g >= 0; g -= 1) {
      const from = path[0];
      let best = 0;
      let most = -Infinity;
      this.down[g]!.forEach((v, k) => {
        // Of two that are as good, the one that moves the strokes less.
        const s =
          v -
          (from === undefined ? 0 : Math.min(jump, bend * Math.abs(this.heights[k]! - this.heights[from]!))) -
          Math.abs(this.heights[k]!) * 1e-6;
        if (s > most) {
          most = s;
          best = k;
        }
      });
      path.unshift(best);
    }
    return path;
  }
  /** What the best page is worth on which stroke `i` lies on none of these words. */
  without(i: number, words: [number, number]): number {
    const g = this.groups.findIndex((group) => group.includes(i));
    return Math.max(
      ...this.heights.map((_, k) =>
        sameWords(words, this.looks[i]![k]!.on) ? -Infinity : this.down[g]![k]! + this.up[g]![k]! - this.own[g]![k]!,
      ),
    );
  }
  /** Each stroke as it lies on the best path. */
  lies(): { look: Look; over: boolean; d: number; group: number }[] {
    const out: { look: Look; over: boolean; d: number; group: number }[] = [];
    this.groups.forEach((g, group) => {
      const k = this.path[group]!;
      for (const i of g)
        out[i] = { look: this.looks[i]![k]!, over: this.onPicture[i]![k]!, d: this.heights[k]!, group };
    });
    return out;
  }
}

export function settle(marks: OldMark[], layouts: Laid[], rules: Rules = RULES): Settled {
  const heights: number[] = [];
  for (let d = -rules.reach; d <= rules.reach; d += rules.step) heights.push(d);
  const trials = layouts.map((l) => new Trial(l, marks, heights, rules));
  const trial = trials.reduce((a, b) => (b.best > a.best + 1e-9 ? b : a));
  const lies = trial.lies();

  // From top to bottom, first those that can tell by themselves where they belong.
  const tops = marks.map((m) => boundsOf(m.pts).top);
  const order = marks.map((_, i) => i).sort((a, b) => tops[a]! - tops[b]! || a - b);
  const smart = order.filter((i) => trial.shape[i] && !lies[i]!.over);
  const certain = marks.map(() => false);
  smart.forEach((i, at) => {
    const { on } = lies[i]!.look;
    if (!on) return;
    const near = smart.slice(Math.max(0, at - rules.beside), at + rules.beside + 1).filter((j) => j !== i);
    const around = near.reduce((sum, j) => sum + (lies[j]!.look.on ? lies[j]!.look.score : 0), 0) / near.length;
    certain[i] =
      around >= rules.around && trial.best - Math.max(...trials.map((t) => t.without(i, on))) >= rules.margin;
  });
  // Then those between them, and ticks and drawings right beside one.
  const first = order.filter((i) => certain[i]);
  const sided = new Set(first.map((i) => lies[i]!.group));
  let next = 0;
  for (const i of order) {
    if (certain[i]) {
      next += 1;
      continue;
    }
    const [above, below] = [first[next - 1], first[next]];
    const { d, group, look, over } = lies[i]!;
    const alike = (j: number | undefined) => j !== undefined && Math.abs(lies[j]!.d - d) <= rules.alike;
    const between = alike(above) && alike(below) && Math.abs(lies[above!]!.d - lies[below!]!.d) <= rules.alike;
    // A line that lies under nothing is no drawing: it stays in doubt.
    certain[i] = trial.shape[i] && !over ? between && look.on !== null : between || sided.has(group);
  }

  const counted = lies.filter((l) => !l.over);
  const told = smart.filter((i) => certain[i]).length;
  return {
    layout: trials.indexOf(trial),
    shifts: lies.map((l) => l.d),
    certain,
    score: counted.length ? counted.reduce((sum, l) => sum + l.look.score, 0) / counted.length : 0,
    smart: smart.length,
    placed: smart.filter((i) => lies[i]!.look.on).length,
    told,
    sure: told >= rules.least && told >= smart.length * rules.part,
  };
}

/** The picture a stroke lies on, if it lies on one. */
export const pictureAt = (pts: Point[], pictures: Box[]): number => pictures.findIndex((p) => isOn(p, boundsOf(pts)));
