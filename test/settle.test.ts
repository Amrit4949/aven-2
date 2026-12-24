import { describe, expect, it } from 'vitest';
import { meaningOf, type WordBox } from '../src/shared/ink/match';
import { packPoints, unpackPoints } from '../src/shared/ink/points';
import { settle, type Laid } from '../src/shared/ink/settle';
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
/** The share of lines and loops that lie on the words they were drawn for. */
function right(marks: Parameters<typeof settle>[0], truth: Truth[], laid: Laid, shifts: number[]): number {
  const smart = truth.map((t, i) => ({ t, i })).filter(({ t }) => t.kind !== 'tick');
  const good = smart.filter(({ t, i }) => {
    const pts = marks[i]!.pts.map((p) => ({ ...p, y: p.y + shifts[i]! }));
    const m = meaningOf(marks[i]!.tool, pts, laid.words, laid.em);
    return m && Math.min(m.to, t.to) - Math.max(m.from, t.from) >= (t.to - t.from) / 2;
  });
  return good.length / smart.length;
}

describe('where old pen marks belong', () => {
  it('finds the layout they were drawn on and is sure of it', () => {
    for (const [n, laid] of [classic, clean].entries()) {
      const { marks, truth } = marksOf(laid, 40);
      const s = settle(marks, [classic, clean]);
      expect(s).toMatchObject({ layout: n, sure: true, exact: true });
      expect(right(marks, truth, laid, s.shifts)).toBeGreaterThan(0.97);
    }
  });
  it('allows for a title that was some px higher or lower', () => {
    const { marks, truth } = marksOf(classic, 40);
    const moved = marks.map((m) => ({ ...m, pts: m.pts.map((p) => ({ ...p, y: p.y + 6 })) }));
    const s = settle(moved, [classic, clean]);
    expect(s.sure).toBe(true);
    expect(right(moved, truth, classic, s.shifts)).toBeGreaterThan(0.97);
  });
  it('is never sure and wrong on a page with other gaps than it knows', () => {
    let sure = 0;
    for (const by of [0.94, 0.96, 0.98, 1.02, 1.04, 1.06])
      for (const n of [6, 15, 40]) {
        const real = page(90, 22 * by, 10 * by);
        const { marks, truth } = marksOf(real, n, n);
        const s = settle(marks, [classic, clean]);
        if (!s.sure) continue;
        sure += 1;
        expect(right(marks, truth, classic, s.shifts)).toBeGreaterThan(0.97);
      }
    expect(sure).toBeLessThan(10);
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
  it('leaves strokes on a picture out of the count', () => {
    const { marks, truth } = marksOf(classic, 40);
    const picture = { left: 100, right: 600, top: 2400, bottom: 2700 };
    const on = { tool: 'pen' as const, pts: unpackPoints(packPoints([{ x: 200, y: 2500, p: 0.5 }, { x: 400, y: 2503, p: 0.5 }], 10), 10) }; // prettier-ignore
    const s = settle([...marks, on, on], [{ ...classic, pictures: [picture] }]);
    expect(s).toMatchObject({ sure: true, smart: truth.filter((t) => t.kind !== 'tick').length });
  });
});
