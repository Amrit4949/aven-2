/* The hidden page. The main process asks it to lay an old note out, to find the words under its pen strokes,
   and to show the page as it was. It has no bridge: it can neither read nor write anything by itself. */

import './sheet.css';
import { importInk, type Page } from '../editor/pen/importInk';
import type { NoteDoc } from '../shared/doc/types';
import { pathsOf } from '../shared/ink/draw';
import { boundsOf } from '../shared/ink/match';
import { AGES, type Age, type OldPageCalls, type OldPageJob, type Piece } from '../shared/ink/oldPage';
import { unpackPoints } from '../shared/ink/points';
import { settle } from '../shared/ink/settle';
import { colourOf } from '../shared/legacy/strokes';
import { Sheet } from './sheet';

/** Colours of the old page's pens. The page is a picture of what was, so it has no themes. */
const PEN = { red: '#d8301a', blue: '#2563d6', green: '#16894a', yellow: '#e0a400', ink: '#2b2b2e' } as const;
const MARKER = { yellow: '#ffe98f', green: '#bfeec8', blue: '#c9e0ff', pink: '#ffd0de' } as const;

let sheet: Sheet | null = null;
let job: OldPageJob | null = null;
let lost = new Set<number>();

async function open(next: OldPageJob): Promise<Sheet> {
  sheet?.close();
  job = next;
  sheet = new Sheet(next);
  await sheet.ready();
  return sheet;
}

const place: OldPageCalls['place'] = async (next) => {
  const page = await open(next);
  const strokes = next.strokes.map((stroke) => ({ stroke, pts: unpackPoints(stroke.pts, 10) }));
  const ways: { age: Age; own: boolean; page: Page }[] = [];
  for (const own of next.font || next.size ? [false, true] : [false]) {
    page.own(own ? next : null);
    for (const age of AGES) {
      await page.as(age);
      ways.push({ age, own, page: page.measure() });
    }
  }
  const found = settle(
    strokes.map((s) => ({ tool: s.stroke.tool, pts: s.pts })),
    ways.map((w) => w.page),
  );
  const way = ways[found.layout]!;
  // It stays laid out as it fits best, for the pictures.
  page.own(way.own ? next : null);
  await page.as(way.age);
  // Only what surely belongs somewhere goes on the words. The rest is shown on a picture of the page.
  const numbers = strokes.map((_, i) => i).filter((i) => found.certain[i]);
  const moved = numbers.map((i) => {
    const { stroke, pts } = strokes[i]!;
    return { stroke, pts: pts.map((p) => ({ ...p, y: p.y + found.shifts[i]! })) };
  });
  const { doc, report } = importInk(page.editor.state.doc, moved, way.page);
  lost = new Set(strokes.map((_, i) => i).filter((i) => !found.certain[i]));
  for (const n of report.unplaced) lost.add(numbers[n]!);
  return {
    age: way.age,
    sure: found.sure,
    score: found.score,
    placed: found.placed,
    smart: found.smart,
    told: found.told,
    from: Math.min(0, ...found.shifts),
    to: Math.max(0, ...found.shifts),
    formatted: report.formatted,
    drawn: report.drawn,
    unplaced: lost.size,
    lost: [...lost].sort((a, b) => a - b),
    ...page.counts,
    strokes: strokes.length,
    doc: found.sure ? (doc.toJSON() as NoteDoc) : null,
  };
};

const cut: OldPageCalls['cut'] = (all, height) => {
  if (!sheet || !job) return [];
  const { root, sheet: paper } = sheet;
  root.querySelector('.old-strokes')?.remove();
  const some = job.strokes.filter((_, i) => all || lost.has(i));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'old-strokes');
  pathsOf(some, 14.5, 10).paths.forEach(({ d, width }, i) => {
    const s = some[i]!;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke-width', String(width));
    const colours: Record<string, string> = s.tool === 'pen' ? PEN : MARKER;
    path.style.stroke = colours[colourOf(s)] ?? PEN.red;
    if (s.tool === 'highlighter') path.style.mixBlendMode = 'multiply';
    svg.append(path);
  });
  paper.append(svg);
  // A stroke may have left the sheet. The picture is as big as both.
  const edge = 16;
  const bounds = some.map((s) => boundsOf(unpackPoints(s.pts, 10)));
  const reach = (from: number, side: 'left' | 'top' | 'right' | 'bottom') =>
    side === 'left' || side === 'top'
      ? Math.min(from, ...bounds.map((b) => b[side] - edge))
      : Math.max(from, ...bounds.map((b) => b[side] + edge));
  const left = Math.floor(reach(0, 'left'));
  const top = Math.floor(reach(0, 'top'));
  const width = Math.ceil(reach(paper.offsetWidth, 'right')) - left;
  const bottom = Math.ceil(reach(paper.offsetHeight, 'bottom'));
  root.style.transform = `translate(${-left}px, ${-top}px)`;
  const pieces: Piece[] = [];
  // All of one height, so that none is a sliver.
  const tall = Math.ceil((bottom - top) / Math.ceil((bottom - top) / height));
  for (let y = top; y < bottom; y += tall) {
    const end = Math.min(bottom, y + tall);
    // The line of a stroke is a little wider than its points.
    if (bounds.some((b) => b.bottom >= y - 2 && b.top <= end + 2))
      pieces.push({ x: 0, y: y - top, width, height: end - y });
  }
  return pieces;
};

/** For the tests: they make their truth on the same page, in one age and with other gaps between the lines. */
const words = async (next: OldPageJob, age: Age, css: string) => {
  const page = await open(next);
  const style = document.createElement('style');
  style.textContent = css;
  page.root.append(style);
  await page.as(age);
  return { ...page.measure(), height: page.sheet.offsetHeight };
};

declare global {
  interface Window {
    oldPage: OldPageCalls & { words: typeof words };
  }
}
window.oldPage = { place, cut, words };
