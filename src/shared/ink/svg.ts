/* A drawing box as a picture of its own (SVG), for readers without Aven: on white paper, with the pen colours of the
   White theme (`--out-…` in tokens.css). A file has no theme to take them from, so they are written out here. */

import { heightOf, paperPath, PAPERS, STEP, strokesOf, UNIT, WIDE, type Paper } from './box';
import { pathsOf } from './draw';

export const PAPER = '#ffffff';
export const LINES = '#b9b9bf';
export const PEN: Record<string, string> = {
  red: '#d8301a',
  blue: '#2563d6',
  green: '#16894a',
  yellow: '#e0a400',
  ink: '#2b2b2e',
};
export const HIGHLIGHTER: Record<string, string> = {
  yellow: '#ffe98f',
  green: '#bfeec8',
  blue: '#c9e0ff',
  pink: '#ffd0de',
  orange: '#ffd9b0',
};
const round = (v: number) => Math.round(v * 100) / 100;

/** Whatever is damaged in it is passed over: the picture must never keep the words round it from being written. */
export function drawingSvg(attrs: Record<string, unknown> | undefined): string {
  const height = round(heightOf(attrs?.height));
  const paper = PAPERS.find((p) => p === attrs?.paper) ?? ('blank' as Paper);
  const lines = paperPath(paper, height);
  const strokes = strokesOf(attrs?.ink).flatMap((stroke) => {
    const pen = stroke.tool === 'pen';
    const colour = (pen ? PEN : HIGHLIGHTER)[stroke.color] ?? (pen ? PEN.ink : HIGHLIGHTER.yellow);
    return pathsOf([stroke], UNIT, STEP).paths.map(
      (p) => `<path d="${p.d}" stroke="${colour}" stroke-width="${p.width}"${pen ? '' : ' opacity=".55"'}/>`,
    );
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${height}" width="${WIDE}" height="${height}">`,
    `<rect width="${WIDE}" height="${height}" fill="${PAPER}"/>`,
    ...(lines ? [`<path d="${lines}" fill="none" stroke="${LINES}" stroke-width=".6"/>`] : []),
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`,
    ...strokes,
    '</g></svg>\n',
  ].join('\n');
}
