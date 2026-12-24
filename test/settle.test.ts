import { describe, expect, it } from 'vitest';
import { meaningOf, type WordBox } from '../src/shared/ink/match';
import { packPoints, unpackPoints } from '../src/shared/ink/points';
import { settle, type Laid, type Settled } from '../src/shared/ink/settle';
import { drawByHand } from './fixtures/oldHand';
import { dice, drawOn, type Truth } from './fixtures/oldInk';

/** A page of `lines` lines with words of many widths. Every fifth line ends a paragraph. */
function page(lines: number, lineHeight: number, gap: number, from = 90): Laid {
  const d = dice(5);
  const words: WordBox[] = [];
  let top = from;
  let at = 1;
  for (let n = 0; n < lines; n += 1) {
    const right = n % 5 === 4 ? 150 + d.below(400) : 640 + d.below(80);
    for (let x = 32; ;) {
      const w = 14 + d.below(70);
      if (x + w > right) break;
      words.push({ from: at, to: at + 5, left: x, right: x + w, top, bottom: top + 19 });
      at += 6;
      x += w + 4;
    }
    top += lineHeight + (n % 5 === 4 ? gap : 0);
  }
  return { words, pictures: [], em: 14.5, line: lineHeight };
}
const classic = page(90, 22, 10);
const clean = page(90, 25.6, 12, 70);
const marksOf = (laid: Laid, n: number, seed = 1) => {
  const { strokes, truth } = drawOn(laid.words, n, seed);
  return { marks: strokes.map((s) => ({ tool: s.tool, pts: unpackPoints(s.pts, 10) })), truth };
};
type Marks = Parameters<typeof settle>[0];
/** Of the lines and loops that are called certain, how many lie on the words they were drawn for. */
function right(marks: Marks, truth: Truth[], laid: Laid, s: Settled) {
  const smart = truth.map((t, i) => ({ t, i })).filter(({ t }) => t.kind !== 'tick');
  const told = smart.filter(({ i }) => s.certain[i]);
  const good = told.filter(({ t, i }) => {
    const pts = marks[i]!.pts.map((p) => ({ ...p, y: p.y + s.shifts[i]! }));
    const m = meaningOf(marks[i]!.tool, pts, laid.words, laid.em);
    // A hand misses the ends of the words, so half of the words or half of the mark is enough.
    return m && Math.min(m.to, t.to) - Math.max(m.from, t.from) >= Math.min(t.to - t.from, m.to - m.from) / 2;
  });
  return { good: good.length, told: told.length, all: smart.length };
}
const byHand = (laid: Laid, n: number, seed: number) => {
  const { strokes, truth } = drawByHand(laid.words, n, seed);
  return { marks: strokes.map((s) => ({ tool: s.tool, pts: unpackPoints(s.pts, 10) })), truth };
};
/** The page as it was before `lines` lines were written into it, `at` of the way down. */
function before(laid: Laid, at: number, lines: number): Laid {
  const tops = [...new Set(laid.words.map((w) => w.top))];
  const from = tops[Math.floor(tops.length * at)]!;
  const to = tops[Math.floor(tops.length * at) + lines]!;
  const up = (w: WordBox) => (w.top < to ? w : { ...w, top: w.top - to + from, bottom: w.bottom - to + from });
  return { ...laid, words: laid.words.filter((w) => w.top < from || w.top >= to).map(up) };
}

describe('where old pen marks belong', () => {
  it('finds the layout they were drawn on and is sure of it', () => {
    for (const [n, laid] of [classic, clean].entries()) {
      const { marks, truth } = marksOf(laid, 40);
      const s = settle(marks, [classic, clean]);
      expect(s).toMatchObject({ layout: n, sure: true });
      const { good, told, all } = right(marks, truth, laid, s);
      expect(good).toBe(told);
      expect(told / all).toBeGreaterThan(0.9);
    }
  });
  it('allows for a title that was some px higher or lower', () => {
    const { marks, truth } = marksOf(classic, 40);
    const moved = marks.map((m) => ({ ...m, pts: m.pts.map((p) => ({ ...p, y: p.y + 6 })) }));
    const s = settle(moved, [classic, clean]);
    expect(s.sure).toBe(true);
    const { good, told, all } = right(moved, truth, classic, s);
    expect(good).toBe(told);
    expect(told / all).toBeGreaterThan(0.9);
  });
  it('puts what an uneven hand drew on the right words, or says that it is not sure', () => {
    /** All that is called certain on `pages` of one kind. */
    const count = (real: (n: number) => Laid) => {
      const sum = { sure: 0, good: 0, told: 0, poor: 0 };
      for (let n = 0; n < 30; n += 1) {
        const { marks, truth } = byHand(real(n), [10, 25, 60][n % 3]!, n + 1);
        const s = settle(marks, [classic, clean]);
        if (!s.sure) continue;
        const { good, told } = right(marks, truth, classic, s);
        sum.sure += 1;
        sum.good += good;
        sum.told += told;
        // One stroke whose ends missed by far is the hand; more on one page is a page that slipped.
        if (told - good > Math.max(1, told * 0.05)) sum.poor += 1;
      }
      return sum;
    };
    const kinds = {
      known: count(() => classic),
      gaps: count((n) => page(90, 22 * [0.94, 0.97, 1.03, 1.06][n % 4]!, 10 * [0.94, 1.06][n % 2]!)),
      // The bar before this one, which looked at the whole page at once, was sure of a page here with 5 of 49 wrong.
      written: count((n) => before(classic, [0.2, 0.5, 0.8][n % 3]!, [1, 2, 5][Math.floor(n / 3) % 3]!)),
    };
    for (const { good, told, poor } of Object.values(kinds)) {
      expect(good / told).toBeGreaterThanOrEqual(0.98);
      expect(poor).toBe(0);
    }
    expect(kinds.known.sure).toBeGreaterThan(15);
  }, 30_000);
  it('leaves a stroke in doubt that a line written in since may have moved, and places the others', () => {
    const real = before(classic, 0.7, 1);
    const { marks, truth } = byHand(real, 60, 4);
    const s = settle(marks, [classic, clean]);
    const { good, told, all } = right(marks, truth, classic, s);
    expect(s.sure).toBe(true);
    expect(good).toBe(told);
    expect(told).toBeLessThan(all);
  });
  it('is not sure where a line higher would do as well', () => {
    // Whole lines, all of one width, and nothing that tells one from the next.
    const words = Array.from({ length: 60 }, (_, i) => ({ from: i * 9 + 1, to: i * 9 + 9, left: 32, right: 700, top: 90 + i * 22, bottom: 109 + i * 22 })); // prettier-ignore
    const laid = { words, pictures: [], em: 14.5, line: 22 };
    const pts = (i: number) => Array.from({ length: 20 }, (_, k) => ({ x: 33 + k * 35, y: 90 + i * 22 + 21, p: 0.5 }));
    const marks = [20, 24, 31, 37].map((i) => ({ tool: 'pen' as const, pts: pts(i) }));
    expect(settle(marks, [laid]).sure).toBe(false);
  });
  it('is not sure of ticks alone, of one stroke, or without words', () => {
    const { marks, truth } = marksOf(classic, 60);
    const ticks = marks.filter((_, i) => truth[i]!.kind === 'tick');
    expect(ticks.length).toBeGreaterThan(3);
    expect(settle(ticks, [classic, clean]).sure).toBe(false);
    expect(settle(marks.slice(0, 1), [classic, clean]).sure).toBe(false);
    expect(settle(marks, [{ ...classic, words: [] }]).sure).toBe(false);
    expect(settle([], [classic])).toMatchObject({ sure: false, shifts: [] });
  });
  it('is not held up by a scribble with tens of thousands of points', () => {
    const pts = Array.from({ length: 60_000 }, (_, i) => ({ x: (i * 7) % 700, y: (i * 13) % 2000, p: 1 }));
    const { marks } = marksOf(classic, 20);
    expect(settle([...marks, { tool: 'pen', pts }], [classic]).certain.at(-1)).toBe(false);
  }, 5000);
  it('leaves strokes on a picture out of the count', () => {
    const { marks, truth } = marksOf(classic, 40);
    const picture = { left: 100, right: 600, top: 2400, bottom: 2700 };
    const on = { tool: 'pen' as const, pts: unpackPoints(packPoints([{ x: 200, y: 2500, p: 0.5 }, { x: 400, y: 2503, p: 0.5 }], 10), 10) }; // prettier-ignore
    const s = settle([...marks, on, on], [{ ...classic, pictures: [picture] }]);
    expect(s).toMatchObject({ sure: true, smart: truth.filter((t) => t.kind !== 'tick').length });
  });
});
