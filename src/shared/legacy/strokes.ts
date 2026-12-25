/* The old app's pen strokes: their colours, and strokes that lay over a picture. */

import type { Stroke } from '../ink/draw';
import { packPoints, unpackPoints } from '../ink/points';

export interface OldStroke {
  tool: 'pen' | 'highlighter';
  colour: string;
  size: 1 | 2 | 3;
  pts: string;
}

const PEN: Record<string, string> = { red: 'red', blue: 'blue', green: 'green', yellow: 'yellow', ink: 'ink' };
const MARKER: Record<string, string> = { red: 'pink', blue: 'blue', green: 'green', yellow: 'yellow', ink: 'yellow' };

/** The name this app has for the colour of an old stroke. */
export const colourOf = (s: OldStroke): string => (s.tool === 'pen' ? PEN : MARKER)[s.colour] ?? 'red';

/** One stroke of an old record, or null if it cannot be read as one. */
export function asStroke(raw: unknown): OldStroke | null {
  const s = raw as Partial<Record<keyof OldStroke, unknown>> | null;
  if (!s || typeof s.pts !== 'string') return null;
  const size = Math.min(3, Math.max(1, Math.round(Number(s.size) || 2))) as 1 | 2 | 3;
  const stroke = {
    tool: s.tool === 'highlighter' ? ('highlighter' as const) : ('pen' as const),
    colour: String(s.colour ?? 'red'),
    size,
    pts: s.pts,
  };
  try {
    return unpackPoints(stroke.pts, 10).length ? stroke : null;
  } catch {
    return null;
  }
}

/** Strokes drawn over a picture that was `width` px wide: now in thousandths of its width. */
export function overPicture(strokes: OldStroke[], width: number): (Stroke & { color: string })[] {
  const by = 1000 / width;
  return strokes.map((s) => ({
    tool: s.tool,
    size: s.size,
    color: colourOf(s),
    pts: packPoints(
      unpackPoints(s.pts, 10).map((p) => ({ x: p.x * by, y: p.y * by, p: p.p })),
      10,
    ),
  }));
}

/** The strokes of an old record that can be read. */
export const strokesIn = (raw: unknown): OldStroke[] =>
  (Array.isArray(raw) ? raw : []).map(asStroke).filter((s): s is OldStroke => s !== null);

/** The sheet an old drawing is shown on, in its px: as large as the drawing was, and larger only where a stroke
    left it, so that a drawing keeps its size and place. */
export function sheetOf(strokes: OldStroke[], width: unknown, height: unknown) {
  const points = strokes.flatMap((s) => unpackPoints(s.pts, 10));
  const reach = (axis: 'x' | 'y', side: 1 | -1) => points.reduce((m, p) => Math.max(m, side * p[axis]), 0);
  const left = -Math.ceil(reach('x', -1));
  const top = -Math.ceil(reach('y', -1));
  return {
    left,
    top,
    width: Math.ceil(Math.max(Number(width) || 1, reach('x', 1))) - left,
    height: Math.ceil(Math.max(Number(height) || 1, reach('y', 1))) - top,
  };
}

/** An old drawing as a drawing box: the same strokes where they stood on its sheet, the box as wide as the sheet.
    Null if there is nothing to read in it. */
export function boxOfDrawing(facts: { strokes?: unknown; width?: unknown; height?: unknown }) {
  const strokes = strokesIn(facts.strokes);
  const sheet = sheetOf(strokes, facts.width, facts.height);
  if (!strokes.length || !Object.values(sheet).every(Number.isFinite)) return null;
  const moved = strokes.map((s) => ({
    ...s,
    pts: packPoints(
      unpackPoints(s.pts, 10).map((p) => ({ x: p.x - sheet.left, y: p.y - sheet.top, p: p.p })),
      10,
    ),
  }));
  return { height: Math.round((sheet.height * 1000) / sheet.width), ink: overPicture(moved, sheet.width) };
}
