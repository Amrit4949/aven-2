/* Turns strokes into one small picture (SVG). Units are the caller's: ems for ink
   on words, thousandths of the picture's width for ink on a picture. */

import { unpackPoints, type Point } from './points';

export interface Stroke {
  tool: 'pen' | 'highlighter';
  size: 1 | 2 | 3;
  pts: string;
}
export interface InkBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Line width in ems at full pressure. */
export const WIDTH = { pen: { 1: 0.1, 2: 0.16, 3: 0.26 }, highlighter: { 1: 0.7, 2: 0.95, 3: 1.3 } } as const;
const STEP = 100;
const n = (v: number) => String(Math.round(v * 1000) / 1000);

/** A smooth path through the points: curves that meet half-way between them. */
export function pathOf(pts: Point[]): string {
  const [a, b] = pts;
  if (!a) return '';
  if (!b) return `M${n(a.x)} ${n(a.y)}h.001`;
  let d = `M${n(a.x)} ${n(a.y)}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p = pts[i]!;
    const q = pts[i + 1]!;
    d += `Q${n(p.x)} ${n(p.y)} ${n((p.x + q.x) / 2)} ${n((p.y + q.y) / 2)}`;
  }
  const z = pts[pts.length - 1]!;
  return `${d}L${n(z.x)} ${n(z.y)}`;
}

/** The strokes as SVG paths, `unit` being one em in the caller's units. */
export function pathsOf(
  strokes: Stroke[],
  unit = 1,
  step = STEP,
): { paths: { d: string; width: number }[]; box: InkBox } {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const paths = strokes.map((s) => {
    const pts = unpackPoints(s.pts, step);
    const full = WIDTH[s.tool][s.size] * unit;
    const mean = pts.reduce((sum, p) => sum + p.p, 0) / (pts.length || 1);
    const width = Math.round((s.tool === 'highlighter' ? full : full * (0.55 + 0.75 * mean)) * 1000) / 1000;
    for (const p of pts) {
      left = Math.min(left, p.x - width);
      right = Math.max(right, p.x + width);
      top = Math.min(top, p.y - width);
      bottom = Math.max(bottom, p.y + width);
    }
    return { d: pathOf(pts), width };
  });
  return { paths, box: { x: left, y: top, w: right - left, h: bottom - top } };
}

const SVG = 'http://www.w3.org/2000/svg';
export function pathElements(strokes: Stroke[], unit: number, step: number): SVGPathElement[] {
  return pathsOf(strokes, unit, step).paths.map(({ d, width }) => {
    const el = document.createElementNS(SVG, 'path');
    el.setAttribute('d', d);
    el.setAttribute('stroke-width', String(width));
    return el;
  });
}

/** An address for the picture of these strokes, to be used as a mask: the theme gives the colour. */
export function maskOf(strokes: Stroke[]): { url: string; box: InkBox } {
  const { paths, box } = pathsOf(strokes);
  const svg = `<svg xmlns="${SVG}" viewBox="${n(box.x)} ${n(box.y)} ${n(box.w)} ${n(box.h)}" preserveAspectRatio="none" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">${paths.map((p) => `<path d="${p.d}" stroke-width="${p.width}"/>`).join('')}</svg>`;
  return { url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, box };
}
