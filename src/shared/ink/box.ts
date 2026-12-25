/* The sizes of a drawing box. All of them are in thousandths of the box's width, so that a box looks the same
   on a narrow page and a wide one, and nothing in it ever moves against anything else. */

import { pathsOf, WIDTH, type Stroke } from './draw';
import { unpackPoints } from './points';

export type BoxStroke = Stroke & { color: string };
export type Paper = 'blank' | 'ruled' | 'grid';
export const PAPERS: Paper[] = ['blank', 'ruled', 'grid'];

/** One em of line width, as on a picture: 22 of the 1,000. */
export const UNIT = 22;
/** Points are kept to a tenth of a thousandth. */
export const STEP = 10;
export const WIDE = 1000;
/** How high a new box is, and how low one may be dragged while it is empty. */
export const NEW_HEIGHT = 360;
export const LEAST_HEIGHT = 120;
/** A stroke that ends nearer to the lower edge than this makes the box grow by `GROW` below it. */
export const NEAR_EDGE = 60;
export const GROW = 160;
/** A box holds this many strokes comfortably; then it says so. */
export const MOST_STROKES = 2000;
/** How far apart the lines of ruled and grid paper are. */
export const RULE = 40;

const seen = new WeakMap<Stroke, boolean>();
/** Whether a stroke can be drawn. One that is damaged stays in the note and is passed over: it must never keep the
    words round it from being shown. */
export function readable(stroke: Stroke | null | undefined): boolean {
  if (!stroke || typeof stroke !== 'object') return false;
  let good = seen.get(stroke);
  if (good === undefined) {
    try {
      good = unpackPoints(stroke.pts, STEP).length > 0 && WIDTH[stroke.tool][stroke.size] > 0;
    } catch {
      good = false;
    }
    seen.set(stroke, good);
  }
  return good;
}
export const strokesOf = (ink: unknown): BoxStroke[] => (Array.isArray(ink) ? ink.filter(readable) : []);
/** A height that can be drawn, whatever is written there. */
export const heightOf = (height: unknown): number => (Number(height) > 0 && Number.isFinite(Number(height)) ? Number(height) : NEW_HEIGHT); // prettier-ignore

const lows = new WeakMap<Stroke, number>();
/** The lowest point any of these strokes reaches, with its width. */
export function lowestOf(ink: readonly Stroke[]): number {
  let low = 0;
  for (const s of ink) {
    if (!readable(s)) continue;
    let own = lows.get(s);
    if (own === undefined) {
      const { box } = pathsOf([s], UNIT, STEP);
      own = box.y + box.h;
      lows.set(s, own);
    }
    low = Math.max(low, own);
  }
  return low;
}

/** The height of a box after a stroke: larger if the stroke came near its lower edge, never smaller. */
export function grown(height: number, stroke: Stroke): number {
  const low = lowestOf([stroke]);
  return low > height - NEAR_EDGE ? Math.ceil(low + GROW) : height;
}

/** The least height a box may be dragged to: its lowest stroke stays in it. */
export const leastHeight = (ink: readonly Stroke[]): number => Math.max(LEAST_HEIGHT, Math.ceil(lowestOf(ink) + 10));

/** The lines of the paper, as one path. */
export function paperPath(paper: Paper, height: number): string {
  if (paper === 'blank') return '';
  let d = '';
  for (let y = RULE; y < height; y += RULE) d += `M0 ${y}H${WIDE}`;
  if (paper === 'grid') for (let x = RULE; x < WIDE; x += RULE) d += `M${x} 0V${height}`;
  return d;
}
