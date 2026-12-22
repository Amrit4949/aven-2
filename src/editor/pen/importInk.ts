/* Old page drawings, turned into marks on words. The old note is laid out once with
   the old page's own sizes (hidden, on the user's computer), the strokes are laid over
   it, and each one is read just as a new stroke would be. The old strokes themselves
   are kept with the note's original, so this can be done again better one day. */

import type { Node as PMNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { anchorFor, meaningOf, type WordBox } from '../../shared/ink/match';
import { packPoints, unpackPoints } from '../../shared/ink/points';
import type { Stroke } from '../../shared/ink/draw';
import { shortId } from '../../shared/doc/ids';
import { wordBoxes } from './words';

export interface OldStroke {
  tool: 'pen' | 'highlighter';
  colour: string;
  size: 1 | 2 | 3;
  pts: string;
}
export interface InkReport {
  formatted: number;
  drawn: number;
  unplaced: number;
}

const PEN: Record<string, string> = { red: 'red', blue: 'blue', green: 'green', yellow: 'yellow', ink: 'ink' };
const MARKER: Record<string, string> = { red: 'pink', blue: 'blue', green: 'green', yellow: 'yellow', ink: 'yellow' };

/** `origin` is the old sheet's top-left corner in the window, `scale` window px per old unit. */
export function importInk(
  view: EditorView,
  strokes: OldStroke[],
  origin: { left: number; top: number },
  scale: number,
): { doc: PMNode; report: InkReport } {
  const { schema } = view.state;
  const { tr } = view.state;
  const report: InkReport = { formatted: 0, drawn: 0, unplaced: 0 };
  const words: WordBox[] = wordBoxes(view);
  const em = parseFloat(getComputedStyle(view.dom).fontSize);
  const free = new Map<string, { at: WordBox; tool: OldStroke['tool']; color: string; strokes: Stroke[] }>();
  for (const s of strokes) {
    const pts = unpackPoints(s.pts, 10).map((p) => ({
      x: origin.left + p.x * scale,
      y: origin.top + p.y * scale,
      p: p.p,
    }));
    const color = (s.tool === 'pen' ? PEN : MARKER)[s.colour] ?? 'red';
    const m = meaningOf(s.tool, pts, words, em);
    if (m) {
      const penColor = s.tool === 'pen' ? color : 'red';
      tr.addMark(
        m.from,
        m.to,
        schema.marks[m.kind]!.create(m.kind === 'strike' ? {} : { color: m.kind === 'highlight' ? color : penColor }),
      );
      report.formatted += 1;
      continue;
    }
    const at = anchorFor(pts, words);
    if (!at) {
      report.unplaced += 1;
      continue;
    }
    const key = `${at.from}:${s.tool}:${color}`;
    const own = free.get(key) ?? { at, tool: s.tool, color, strokes: [] };
    own.strokes.push({
      tool: s.tool,
      size: s.size,
      pts: packPoints(
        pts.map((p) => ({ x: (p.x - at.left) / em, y: (p.y - at.top) / em, p: p.p })),
        100,
      ),
    });
    free.set(key, own);
    report.drawn += 1;
  }
  for (const { at, color, strokes: drawn } of free.values())
    tr.addMark(at.from, at.to, schema.marks.ink!.create({ id: shortId(), color, strokes: drawn }));
  joinNeighbours(tr);
  return { doc: tr.doc, report };
}

/** Two strokes on neighbouring words were meant as one: the space between them gets the mark too. */
function joinNeighbours(tr: Transaction): void {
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
