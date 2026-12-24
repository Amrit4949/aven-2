/* What stood beside the old notes: pictures, recordings, documents and drawings, made ready to be kept. */

import { pathsOf } from '../../shared/ink/draw';
import { unpackPoints } from '../../shared/ink/points';
import { asStroke, colourOf, type OldStroke } from '../../shared/legacy/strokes';
import type { NewFile } from '../library/notes';
import { text, type OldFile, type OldRecord } from './types';

export type FileKind = 'picture' | 'recording' | 'document' | 'drawing' | 'pageInk' | 'revisions' | 'other';
export function kindOf(facts: OldRecord): FileKind {
  switch (facts.kind) {
    case undefined:
    case null:
    case 'picture':
    case 'image':
      return 'picture';
    case 'audio':
      return 'recording';
    case 'document':
    case 'drawing':
    case 'pageInk':
    case 'revisions':
      return facts.kind;
    default:
      return 'other';
  }
}

export const strokesOf = (facts: OldRecord): OldStroke[] =>
  (Array.isArray(facts.strokes) ? facts.strokes : []).map(asStroke).filter((s): s is OldStroke => s !== null);

/** Which picture a drawing lies over, or null. How the old app wrote this down is not known, so any
    field of the drawing that holds the id of a picture counts. */
export function pictureUnder(facts: OldRecord, isPicture: (id: string) => boolean): string | null {
  for (const [key, value] of Object.entries(facts))
    if (key !== 'id' && typeof value === 'string' && isPicture(value.toLowerCase())) return value.toLowerCase();
  return null;
}

/* The colours of the White theme (tokens.css), written into the picture itself: a drawing keeps its own
   colours on every ground, as a photograph does. */
export const ON_WHITE = {
  pen: { red: '#d8301a', blue: '#2563d6', green: '#16894a', yellow: '#e0a400', ink: '#2b2b2e' },
  highlighter: { pink: '#ffd0de', blue: '#c9e0ff', green: '#bfeec8', yellow: '#ffe98f', red: '#ffd0de' },
} as const;

/** The strokes of a drawing as a picture on white, never smaller than the drawing was. */
export function drawingAsSvg(facts: OldRecord): { bytes: Uint8Array; info: NewFile } | null {
  const strokes = strokesOf(facts);
  const { paths } = pathsOf(strokes, 16, 10);
  const points = strokes.flatMap((s) => unpackPoints(s.pts, 10));
  // Only a stroke that left the sheet makes it bigger, so that a drawing keeps its size and place.
  const reach = (axis: 'x' | 'y', side: 1 | -1) => points.reduce((m, p) => Math.max(m, side * p[axis]), 0);
  const left = -Math.ceil(reach('x', -1));
  const top = -Math.ceil(reach('y', -1));
  const width = Math.ceil(Math.max(Number(facts.width) || 1, reach('x', 1))) - left;
  const height = Math.ceil(Math.max(Number(facts.height) || 1, reach('y', 1))) - top;
  if (![left, top, width, height].every(Number.isFinite)) return null;
  const drawn = paths.map((p, i) => {
    const s = strokes[i] as OldStroke;
    const colours: Record<string, string> = ON_WHITE[s.tool];
    const under = s.tool === 'highlighter' ? ' style="mix-blend-mode:multiply"' : '';
    return `<path d="${p.d}" stroke="${colours[colourOf(s)] ?? ON_WHITE.pen.red}" stroke-width="${p.width}"${under}/>`;
  });
  // The same bytes are kept once. Two empty drawings are still two: one of them may be drawn on later.
  const own = text(facts.id).replace(/[^\w-]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" id="d-${own}" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#ffffff"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${drawn.join('')}</g></svg>`;
  return {
    bytes: new TextEncoder().encode(svg),
    info: {
      kind: 'picture',
      mime: 'image/svg+xml',
      name: 'Drawing',
      width,
      height,
      // Just as they were, for the drawing box of phase 07.
      data: { strokes: facts.strokes, width: facts.width, height: facts.height },
    },
  };
}

const START: [string, string][] = [
  ['89504e47', 'image/png'],
  ['ffd8ff', 'image/jpeg'],
  ['47494638', 'image/gif'],
  ['52494646', 'image/webp'],
];
function pictureMime(facts: OldRecord, bytes: Uint8Array): string {
  const said = text(facts.mime).split(';')[0]?.trim().toLowerCase() ?? '';
  if (said.startsWith('image/')) return said === 'image/jpg' ? 'image/jpeg' : said;
  const head = Buffer.from(bytes.subarray(0, 4)).toString('hex');
  return START.find(([s]) => head.startsWith(s))?.[1] ?? 'image/png';
}
/** Words the old app had read in a picture. */
function wordsIn(facts: OldRecord): string {
  const { ocr } = facts;
  return typeof ocr === 'string' ? ocr : text((ocr as OldRecord | null | undefined)?.text);
}
const size = (v: unknown) => (Number(v) > 0 ? Math.round(Number(v)) : undefined);

/** The file to be kept, or null when its bytes are not there. */
export function fileFrom({ facts, bytes }: OldFile): { bytes: Uint8Array; info: NewFile } | null {
  const kind = kindOf(facts);
  if (kind === 'drawing') return drawingAsSvg(facts);
  if (!bytes?.length) return null;
  const name = text(facts.name);
  if (kind === 'picture')
    return {
      bytes,
      info: {
        kind: 'picture',
        name,
        mime: pictureMime(facts, bytes),
        width: size(facts.width),
        height: size(facts.height),
        words: wordsIn(facts),
      },
    };
  const mime = text(facts.mime).split(';')[0]?.trim().toLowerCase();
  if (kind === 'recording') {
    const seconds = Number(facts.duration) > 0 ? Number(facts.duration) : undefined;
    return { bytes, info: { kind: 'recording', name: name || 'Recording', mime: mime || 'audio/webm', seconds } };
  }
  return { bytes, info: { kind: 'document', name: name || 'Document', mime: mime || 'application/octet-stream' } };
}
