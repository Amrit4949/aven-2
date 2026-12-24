/* What did the pen mean? A line under words is an underline, a line through the
   middle strikes them out, a loop round them is a ring, and the highlighter marks
   them. Such a mark becomes formatting ON the words, so it can never drift away.
   Anything else (a tick, an arrow, handwriting) stays a drawing, tied to a word. */

import type { Point } from './points';

export interface WordBox {
  from: number;
  to: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Meaning {
  kind: 'underline' | 'strike' | 'highlight' | 'ring';
  from: number;
  to: number;
}

/** A meaning with what it was read from: the words that were hit, and how far the stroke lies from the
    height where such a mark belongs, in heights of the line. */
export interface Reading {
  kind: Meaning['kind'];
  hit: WordBox[];
  off: number;
}

export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}
export function boundsOf(points: Point[]): Bounds {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom, width: right - left, height: bottom - top };
}

const pathLength = (pts: Point[]) =>
  pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y) : 0), 0);

/** Where on the line each kind of mark belongs: 0 is the top of the letters, 1 the bottom. */
const BEST: Record<Meaning['kind'], number> = { underline: 1.1, highlight: 0.55, strike: 0.5, ring: 0.5 };

interface Line {
  words: WordBox[];
  top: number;
  bottom: number;
}
function linesOf(words: WordBox[]): Line[] {
  const lines: Line[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    const previous = last?.words[last.words.length - 1];
    if (
      last &&
      previous &&
      Math.abs(w.bottom - last.bottom) < (last.bottom - last.top) * 0.4 &&
      w.left >= previous.left
    ) {
      last.words.push(w);
      last.top = Math.min(last.top, w.top);
      last.bottom = Math.max(last.bottom, w.bottom);
    } else lines.push({ words: [w], top: w.top, bottom: w.bottom });
  }
  return lines;
}

/** Whether a stroke has the form of a line or of a loop, wherever it lies. */
export function shapeOf(tool: 'pen' | 'highlighter', points: Point[], em: number): 'line' | 'loop' | null {
  if (points.length < 2) return null;
  const b = boundsOf(points);
  const length = pathLength(points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const gap = Math.hypot(first.x - last.x, first.y - last.y);
  // Going over the same words twice or three times is still one line.
  const thin = b.height <= Math.max(em * 0.55, Math.min(em * 1.1, b.width * 0.12));
  if (b.width >= em * 1.1 && thin && length < b.width * (tool === 'highlighter' ? 8 : b.height < em * 0.5 ? 4 : 1.6))
    return 'line';
  const looped =
    tool === 'pen' &&
    gap <= Math.max(b.width, b.height) * 0.5 &&
    length >= (b.width + b.height) * 1.3 &&
    length <= (b.width + b.height) * 2.6;
  return looped && b.height <= em * 4.5 ? 'loop' : null;
}

/** `em` is the size of the text in the same units as the points. `words` are in reading order. */
export function meaningOf(tool: 'pen' | 'highlighter', points: Point[], words: WordBox[], em: number): Meaning | null {
  const read = readStroke(tool, points, words, em);
  return read && { kind: read.kind, from: read.hit[0]!.from, to: read.hit[read.hit.length - 1]!.to };
}

export function readStroke(
  tool: 'pen' | 'highlighter',
  points: Point[],
  words: WordBox[],
  em: number,
  shape = shapeOf(tool, points, em),
): Reading | null {
  if (!shape) return null;
  const b = boundsOf(points);
  const near = words.filter(
    (w) =>
      w.bottom > b.top - em * 1.6 &&
      w.top < b.bottom + em * 1.6 &&
      w.right > b.left - em * 0.4 &&
      w.left < b.right + em * 0.4,
  );
  if (!near.length) return null;

  if (shape === 'line') {
    const y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    let best: { line: Line; score: number; kind: Meaning['kind']; off: number } | null = null;
    for (const line of linesOf(near)) {
      const h = line.bottom - line.top;
      const depth = (y - line.top) / h; // 0 = top of the letters, 1 = bottom
      const [kind, score]: [Meaning['kind'], number] =
        tool === 'highlighter'
          ? ['highlight', Math.abs(depth - 0.55)]
          : depth >= 0.66
            ? ['underline', Math.abs(depth - 1.1)]
            : ['strike', Math.abs(depth - 0.5) + 0.3];
      const allowed =
        kind === 'highlight' ? depth > -0.15 && depth < 1.25 : kind === 'underline' ? depth < 1.75 : depth > 0.34;
      if (allowed && (!best || score < best.score)) {
        const off = Math.abs(depth - BEST[kind]);
        best = { line, score, kind, off };
      }
    }
    if (!best) return null;
    const hit = best.line.words.filter((w) => {
      const over = Math.min(w.right, b.right) - Math.max(w.left, b.left);
      return over >= Math.min((w.right - w.left) * 0.45, em * 2.5);
    });
    return hit.length ? { kind: best.kind, hit, off: best.off } : null;
  }

  const hit = near.filter((w) => {
    const cx = (w.left + w.right) / 2;
    const cy = (w.top + w.bottom) / 2;
    const over = Math.min(w.right, b.right) - Math.max(w.left, b.left);
    return cy > b.top && cy < b.bottom && ((cx > b.left && cx < b.right) || over > (w.right - w.left) * 0.6);
  });
  const lines = linesOf(hit);
  if (lines.length !== 1) return null;
  const [line] = lines as [Line];
  return {
    kind: 'ring',
    hit,
    off: Math.abs((b.top + b.bottom - line.top - line.bottom) / 2 / (line.bottom - line.top)),
  };
}

/** The word a free drawing belongs to: the closest one, leaning to the line it starts on. */
export function anchorFor(points: Point[], words: WordBox[]): WordBox | null {
  if (!points.length) return null;
  const b = boundsOf(points);
  const cx = Math.min(b.left + b.width / 2, b.left + 40);
  const cy = (b.top + b.bottom) / 2;
  let best: WordBox | null = null;
  let least = Infinity;
  for (const w of words) {
    const dx = Math.max(w.left - cx, 0, cx - w.right);
    const dy = Math.max(w.top - cy, 0, cy - w.bottom);
    const d = dx * dx + dy * dy * 9;
    if (d < least) {
      least = d;
      best = w;
    }
  }
  return best;
}
