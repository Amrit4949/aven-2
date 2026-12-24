/* Old page drawings, turned into marks on words. The old note is laid out once with the old page's own
   sizes (hidden, src/old-page), the strokes are laid over it, and each one is read just as a new stroke
   would be. The old strokes themselves are kept with the note's original, so this can be done again
   better one day. */

import type { Node as PMNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { anchorFor, meaningOf, type WordBox } from '../../shared/ink/match';
import { packPoints, type Point } from '../../shared/ink/points';
import type { Stroke } from '../../shared/ink/draw';
import { pictureAt, type Laid } from '../../shared/ink/settle';
import { colourOf, type OldStroke } from '../../shared/legacy/strokes';

export interface InkReport {
  /** Became an underline, a highlight, a ring, or a line through words. */
  formatted: number;
  /** Stayed a drawing, on a word or on a picture. */
  drawn: number;
  /** Numbers of the strokes that found no place, as on words written as code. */
  unplaced: number[];
}
/** A page of the old app, with the place of each picture in the note. */
export type Page = Laid & { places: number[] };
type Colour = { from: number; to: number; kind: string; color: string };

/** `pts` are the points of each stroke in px of the page, moved to where they belong. */
export function importInk(
  doc: PMNode,
  strokes: { stroke: OldStroke; pts: Point[] }[],
  { words, pictures, places, em }: Page,
): { doc: PMNode; report: InkReport } {
  const { marks } = doc.type.schema;
  const tr = new Transform(doc);
  const report: InkReport = { formatted: 0, drawn: 0, unplaced: [] };
  const free = new Map<string, { at: WordBox; color: string; strokes: Stroke[]; numbers: number[] }>();
  const done: Colour[] = [];
  /** Whether any of these words really has the mark: words written as code take none. */
  const has = (from: number, to: number, type: string) => tr.doc.rangeHasMark(from, to, marks[type]!);

  strokes.forEach(({ stroke: s, pts }, i) => {
    const color = colourOf(s);
    const on = pictureAt(pts, pictures);
    if (on >= 0) {
      const box = pictures[on]!;
      const by = 1000 / (box.right - box.left);
      const pos = places[on]!;
      const there = (tr.doc.nodeAt(pos)?.attrs.ink as unknown[] | null) ?? [];
      const own = pts.map((p) => ({ x: (p.x - box.left) * by, y: (p.y - box.top) * by, p: p.p }));
      tr.setNodeAttribute(pos, 'ink', [...there, { tool: s.tool, size: s.size, color, pts: packPoints(own, 10) }]);
      report.drawn += 1;
      return;
    }
    const m = meaningOf(s.tool, pts, words, em);
    // Words carry one colour of each kind. A second one over the same words stays a drawing, so that both are seen.
    const taken = m && done.some((d) => d.kind === m.kind && d.color !== color && d.from < m.to && m.from < d.to);
    if (m && !taken) {
      tr.addMark(m.from, m.to, marks[m.kind]!.create(m.kind === 'strike' ? {} : { color }));
      if (has(m.from, m.to, m.kind)) {
        done.push({ from: m.from, to: m.to, kind: m.kind, color });
        report.formatted += 1;
      } else report.unplaced.push(i);
      return;
    }
    const at = anchorFor(pts, words);
    if (!at) {
      report.unplaced.push(i);
      return;
    }
    const key = `${at.from}:${s.tool}:${color}`;
    const own = free.get(key) ?? { at, color, strokes: [], numbers: [] };
    own.strokes.push({
      tool: s.tool,
      size: s.size,
      pts: packPoints(
        pts.map((p) => ({ x: (p.x - at.left) / em, y: (p.y - at.top) / em, p: p.p })),
        100,
      ),
    });
    own.numbers.push(i);
    free.set(key, own);
  });
  // The same strokes give the same note each time, so the ids are counted and not drawn by lot.
  let id = 0;
  for (const { at, color, strokes: drawn, numbers } of free.values()) {
    id += 1;
    const mark = marks.ink!.create({ id: `old-${id}`, color, strokes: drawn });
    tr.addMark(at.from, at.to, mark);
    let found = false;
    tr.doc.nodesBetween(at.from, at.to, (n) => {
      found ||= mark.isInSet(n.marks);
    });
    if (found) report.drawn += drawn.length;
    else report.unplaced.push(...numbers);
  }
  joinNeighbours(tr);
  return { doc: tr.doc, report };
}

/** Two strokes on neighbouring words were meant as one: the space between them gets the mark too. */
function joinNeighbours(tr: Transform): void {
  tr.doc.descendants((block, at) => {
    if (!block.isTextblock) return true;
    block.forEach((node, offset, i) => {
      const before = i ? block.child(i - 1) : null;
      const after = block.maybeChild(i + 1);
      if (!node.isText || !/^\s+$/.test(node.text as string) || !before || !after) return;
      for (const m of before.marks) {
        if (
          ['underline', 'highlight', 'strike'].includes(m.type.name) &&
          m.isInSet(after.marks) &&
          !m.isInSet(node.marks)
        )
          tr.addMark(at + 1 + offset, at + 1 + offset + node.nodeSize, m);
      }
    });
    return false;
  });
}
