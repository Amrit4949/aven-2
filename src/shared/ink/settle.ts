/* Where did the old pen marks lie? An old stroke is only a place on a page. The page is laid out again in
   each way the old app had, and the strokes are laid over it. If the layout is not quite the old one, words
   stand a little higher or lower than they did, more so further down. So the strokes are taken in groups
   from top to bottom, and each group may move up or down a little from the one before it.

   The danger is a whole line: in dense text the line above looks nearly as good. So the answer is only
   called sure if every other way to lay the strokes, with some of them on other words, is clearly worse. */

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
  /** The page is laid out just as it was: every stroke fits with the same small shift. */
  exact: boolean;
  sure: boolean;
  /** Numbers only, for the report and the tests. */
  score: number;
  /** Lines and loops that found their words, of all lines and loops that do not lie on a picture. */
  placed: number;
  smart: number;
  /** The least that any other placing is worse, for each stroke that would then lie on other words. */
  lead: number;
  /** The same for all those strokes together. */
  gain: number;
}

/* Chosen on some 6,000 made-up pages with 3 to 165 strokes (test/fixtures/oldInk.ts), in the three ages and with
   lines and gaps 1.5 to 6 % off. Laid out exactly: a lead of 0.15 or more nearly always, and a gain that grows
   with the strokes. Not laid out so, but taken for it: only with few strokes and a gain below 2.5, all 6 px off.
   Bent: of 239 pages with these numbers 99.9 of 100 strokes were right; with a lead of 0.2 and a gain of 0.3,
   99.6, and 18 of 455 pages had more than one in 20 wrong. */
export const RULES = {
  /** Strokes further apart than this many ems are not of one group, and no group is taller than `tall`. */
  gap: 2,
  tall: 5,
  /** How far a group may be moved, in px, and in what steps. */
  reach: 80,
  step: 2,
  /** A page counts as laid out exactly as it was if one small shift for all is worse than the best bends by no
      more than this, for each stroke. Bends always win a little: they follow the shaking of the hand. */
  exact: 0.03,
  /** What one px of difference between two groups costs, and what one px costs at the start beyond `start`. */
  bend: 0.02,
  start: 8,
  startBend: 0.02,
  /** Lines and loops that must have found words, of all of them. */
  placed: 0.9,
  /** When it is sure: the least mean score, and how much worse every other placing must be, for each stroke that
      would lie on other words and for all of them. On a page laid out exactly the strokes bear each other out. */
  straight: { score: 0.8, lead: 0.12, gain: 1.2 },
  /** If such a page seems to begin further off than this, more has to speak for it. */
  far: 4,
  farGain: 3,
  /** Where the strokes had to be bent to the page, one slip of a line costs little, so each stroke has to tell
      its line clearly, and there must be enough of them. */
  bent: { score: 0.88, lead: 0.25, gain: 0.5 },
  bentLeast: 8,
};
export type Rules = typeof RULES;

interface Look {
  score: number;
  /** The words it lies on; null for a stroke that means nothing here. */
  on: [number, number] | null;
}

/** How well one stroke lies on this page when it is moved to these points. */
export function lookAt(tool: OldMark['tool'], pts: Point[], shape: 'line' | 'loop' | null, near: WordBox[], em: number): Look {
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
        const pts = m.pts.map((p) => ({ ...p, y: p.y + d }));
        return lookAt(m.tool, pts, this.shape[i]!, close, em);
      });
      this.onPicture.push(over);
      return looks;
    });
    this.groups = groupsOf(bounds, em, rules);
    this.own = this.groups.map((g) => heights.map((_, k) => g.reduce((sum, i) => sum + this.looks[i]![k]!.score, 0)));
    const bend = (a: number, b: number) => rules.bend * Math.abs(heights[a]! - heights[b]!);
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
    this.path = this.through(null);
    this.best = Math.max(...(this.down[this.down.length - 1] ?? [0]));
  }

  /** The best path; or the best one that goes through group `at` at one of these heights. */
  through(at: { group: number; heights: number[] } | null): number[] {
    const n = this.groups.length;
    if (!n) return [];
    const { bend } = this.rules;
    const pick = (values: number[], from?: number) => {
      let best = 0;
      let most = -Infinity;
      values.forEach((v, k) => {
        // Of two that are as good, the one that moves the strokes less.
        const s =
          v -
          (from === undefined ? 0 : bend * Math.abs(this.heights[k]! - this.heights[from]!)) -
          Math.abs(this.heights[k]!) * 1e-6;
        if (s > most) {
          most = s;
          best = k;
        }
      });
      return best;
    };
    const path: number[] = Array.from({ length: n }, () => 0);
    const g = at?.group ?? n - 1;
    path[g] = pick(
      this.heights.map((_, k) =>
        at && !at.heights.includes(k) ? -Infinity : this.down[g]![k]! + this.up[g]![k]! - this.own[g]![k]!,
      ),
    );
    for (let i = g - 1; i >= 0; i -= 1) path[i] = pick(this.down[i]!, path[i + 1]);
    for (let i = g + 1; i < n; i += 1) path[i] = pick(this.up[i]!, path[i - 1]);
    return path;
  }
  /** What a path is worth, the cost of its bends taken off. */
  worth(path: number[]): number {
    return path.reduce((sum, k, g) => {
      const d = this.heights[k]!;
      const cost =
        g === 0
          ? this.rules.startBend * Math.max(0, Math.abs(d) - this.rules.start)
          : this.rules.bend * Math.abs(d - this.heights[path[g - 1]!]!);
      return sum + this.own[g]![k]! - cost;
    }, 0);
  }
  /** Each stroke as it lies on this path. */
  lies(path: number[]): { look: Look; over: boolean; d: number }[] {
    const out: { look: Look; over: boolean; d: number }[] = [];
    this.groups.forEach((g, n) => {
      const k = path[n]!;
      for (const i of g) out[i] = { look: this.looks[i]![k]!, over: this.onPicture[i]![k]!, d: this.heights[k]! };
    });
    return out;
  }
}

export function settle(marks: OldMark[], layouts: Laid[], rules: Rules = RULES): Settled {
  const heights: number[] = [];
  for (let d = -rules.reach; d <= rules.reach; d += rules.step) heights.push(d);
  const trials = layouts.map((l) => new Trial(l, marks, heights, rules));
  const flat = (t: Trial, k: number) => t.groups.map(() => k);
  const near = heights.map((_, k) => k).filter((k) => Math.abs(heights[k]!) <= rules.start);

  // Either one small shift for the whole page, or a path that bends.
  const paths = trials.map((t) => ({ trial: t, path: t.path, worth: t.worth(t.path), exact: false }));
  const flats = trials.map((t) =>
    near
      .map((k) => ({ trial: t, path: flat(t, k), worth: t.worth(flat(t, k)), exact: true, d: Math.abs(heights[k]!) }))
      .reduce((a, b) => (b.worth > a.worth + 1e-9 || (b.worth > a.worth - 1e-9 && b.d < a.d) ? b : a)),
  );
  const best = <T extends { worth: number }>(all: T[]) => all.reduce((a, b) => (b.worth > a.worth + 1e-9 ? b : a));
  const bent = best(paths);
  const straight = best(flats);
  const won = straight.worth >= bent.worth - rules.exact * marks.length ? straight : bent;
  const { trial, path, worth, exact } = won;
  const lies = trial.lies(path);

  // Every other placing that is worth a thought, held against this one.
  let lead = Infinity;
  let gain = Infinity;
  const rival = (t: Trial, other: number[]) => {
    const there = t.lies(other);
    const differ = lies.filter((l, i) => trial.shape[i] && !l.over && !sameWords(l.look.on, there[i]!.look.on)).length;
    if (!differ) return;
    const by = worth - t.worth(other);
    gain = Math.min(gain, by);
    lead = Math.min(lead, by / differ);
  };
  const clamp = (k: number) => Math.min(heights.length - 1, Math.max(0, k));
  for (const t of trials) {
    if (t !== trial) rival(t, exact ? flats[trials.indexOf(t)]!.path : t.path);
    const lines = Math.round(t.laid.line / rules.step);
    for (const by of [-lines, lines])
      rival(
        t,
        (exact ? flats[trials.indexOf(t)]!.path : t.path).map((k) => clamp(k + by)),
      );
    if (exact) heights.forEach((_, k) => rival(t, flat(t, k)));
  }
  if (!exact) {
    // One group, and with it all that follows or comes before, may have slipped by a line.
    const line = trial.laid.line / rules.step;
    path.forEach((k, group) => {
      for (const side of [-1, 1]) {
        const some = heights.map((_, j) => j).filter((j) => Math.abs(j - k - side * line) <= line * 0.4);
        if (some.length) rival(trial, trial.through({ group, heights: some }));
      }
    });
  }

  const counted = lies.filter((l) => !l.over);
  const smart = lies.filter((l, i) => !l.over && trial.shape[i]);
  const placed = smart.filter((l) => l.look.on).length;
  const score = counted.length ? counted.reduce((sum, l) => sum + l.look.score, 0) / counted.length : 0;
  const finite = (n: number) => (Number.isFinite(n) ? n : 0);
  const need = { ...(exact ? rules.straight : rules.bent) };
  if (exact && Math.abs(lies[0]?.d ?? 0) > rules.far) need.gain = rules.farGain;
  return {
    layout: trials.indexOf(trial),
    shifts: lies.map((l) => l.d),
    exact,
    score,
    placed,
    smart: smart.length,
    lead: finite(lead),
    gain: finite(gain),
    sure:
      placed > 0 &&
      placed >= smart.length * rules.placed &&
      (exact || smart.length >= rules.bentLeast) &&
      score >= need.score &&
      finite(lead) >= need.lead &&
      finite(gain) >= need.gain,
  };
}

/** The picture a stroke lies on, if it lies on one. */
export const pictureAt = (pts: Point[], pictures: Box[]): number => pictures.findIndex((p) => isOn(p, boundsOf(pts)));
