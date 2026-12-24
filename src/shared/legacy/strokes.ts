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
