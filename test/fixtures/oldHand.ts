/* Pen strokes like those of a real hand. The numbers follow 199 strokes on two real old notes (`realInk.mjs` prints
   them): a line keeps its height well, it leans, it is gone over twice, and it has few points. How far its ends miss
   the words was measured while those notes were still laid out in the wrong letters: 10 px and often 30. On the one
   note that is laid out right it is less than 15, but for one end. So this hand is looser than that one, and the bar is safer for it. */
import type { WordBox } from '../../src/shared/ink/match';
import { packPoints, type Point } from '../../src/shared/ink/points';
import type { OldStroke } from '../../src/shared/legacy/strokes';
import { dice, linesOf, type Truth } from './oldInk';

/** `n` strokes of one person, who has a height and a care of their own, on words that lie at these places. */
export function drawByHand(words: WordBox[], n: number, seed: number): { strokes: OldStroke[]; truth: Truth[] } {
  const d = dice(seed);
  const own = { depth: d.about(1.13, 0.06), far: 0.15 + d.next() * 0.25, waver: 0.3 + d.next() * 0.8 };
  const all = linesOf(words.filter((w) => w.right - w.left > 3));
  const strokes: OldStroke[] = [];
  const truth: Truth[] = [];
  const used = new Set<number>();
  /** How far an end of a line misses the end of the words. */
  const miss = () => d.about(0, d.next() < own.far ? 20 : 6);
  for (let tries = 0; strokes.length < n && tries < n * 60; tries += 1) {
    const at = d.below(all.length);
    if (used.has(at)) continue;
    const line = all[at]!;
    const roll = d.next();
    const kind: Truth['kind'] =
      roll < 0.45 ? 'underline' : roll < 0.7 ? 'highlight' : roll < 0.74 ? 'strike' : roll < 0.82 ? 'ring' : 'tick';
    const start = d.next() < 0.3 ? 0 : d.below(line.length);
    const a = line[start]!;
    const b = line[Math.min(line.length - 1, start + d.below(kind === 'ring' ? 2 : 7))]!;
    const h = a.bottom - a.top;
    if (kind !== 'tick' && b.right - a.left < 24) continue;
    used.add(at);
    const pts: Point[] = [];
    const add = (x: number, y: number) => pts.push({ x, y, p: 0.5 });
    if (kind === 'tick') {
      // Beside the line: a tick, or a word written by hand.
      const [first, last] = [line[0]!, line[line.length - 1]!];
      const after = d.next() < 0.6;
      const y = (first.top + first.bottom) / 2 + d.about(0, 4);
      const x = after ? last.right + 6 + d.next() * 20 : first.left - 22 - d.next() * 8;
      const size = 0.8 + d.next() * 0.9;
      if (after && d.next() < 0.5) for (let k = 0; k < 14; k += 1) add(x + k * 3, y + d.about(0, 5));
      else for (const [i, j] of [[0, 0], [5, 7], [14, -8]] as const) add(x + i * size, y + j * size); // prettier-ignore
      const to = after ? last : first;
      truth.push({ kind, from: to.from, to: to.to });
    } else if (kind === 'ring') {
      const [cx, cy] = [(a.left + b.right) / 2 + d.about(0, 3), (a.top + a.bottom) / 2 + d.about(0, 2)];
      const [rx, ry] = [(b.right - a.left) / 2 + 3 + d.next() * 9, h / 2 + 1 + d.next() * 5];
      const [from, turn, tilt] = [d.next() * 6, 6.28 * (0.93 + d.next() * 0.2), d.about(0, 0.05)];
      for (let k = 0; k <= 18; k += 1) {
        const x = rx * Math.cos(from + (k / 18) * turn);
        add(cx + x + d.about(0, 0.7), cy + ry * Math.sin(from + (k / 18) * turn) + x * tilt + d.about(0, 0.7));
      }
      truth.push({ kind, from: a.from, to: b.to });
    } else {
      const depth = kind === 'underline' ? d.about(own.depth, 0.08) : d.about(0.53, kind === 'strike' ? 0.05 : 0.1);
      const left = a.left + miss();
      const right = Math.max(left + 20, b.right + miss());
      const steps = 2 + d.below(12);
      const [lean, bow] = [d.about(0, 2.6), d.about(0, 1.2)];
      const y = (t: number) =>
        a.top + h * depth + lean * (t - 0.5) + bow * (4 * t * (1 - t) - 0.67) + d.about(0, own.waver);
      for (let k = 0; k <= steps; k += 1) add(left + ((right - left) * k) / steps, y(k / steps));
      // Gone over a second time, a little beside the first.
      const again = d.next() < (kind === 'highlight' ? 0.25 : 0.08) ? (kind === 'highlight' ? 5 : 2) : 0;
      if (again) for (let k = steps; k >= 0; k -= 1) add(left + ((right - left) * k) / steps, y(k / steps) + again);
      truth.push({ kind, from: a.from, to: b.to });
    }
    strokes.push(
      kind === 'highlight'
        ? { tool: 'highlighter', colour: d.next() < 0.7 ? 'yellow' : 'green', size: 2, pts: packPoints(pts, 10) }
        : { tool: 'pen', colour: d.next() < 0.6 ? 'red' : 'blue', size: 2, pts: packPoints(pts, 10) },
    );
  }
  return { strokes, truth };
}
