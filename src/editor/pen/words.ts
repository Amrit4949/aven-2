import type { EditorView } from '@tiptap/pm/view';
import type { WordBox } from '../../shared/ink/match';
import { seenWithin } from '../plugins/wideTable';

/** Every word drawn between two heights of the window, with its place in the note and on the screen. Of a wide
    table, the words its frame hides are left out, and a word it cuts is only as wide as what is seen of it. */
export function wordBoxes(view: EditorView, top = -Infinity, bottom = Infinity): WordBox[] {
  const out: WordBox[] = [];
  const range = document.createRange();
  view.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const dom = view.nodeDOM(pos) as HTMLElement | null;
    const box = dom?.getBoundingClientRect?.();
    if (!dom || !box || !box.height || box.bottom < top || box.top > bottom) return false;
    const seen = seenWithin(dom);
    const walk = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode() as Text | null; t; t = walk.nextNode() as Text | null) {
      const start = view.posAtDOM(t, 0);
      for (const m of t.data.matchAll(/\S+/g)) {
        range.setStart(t, m.index);
        range.setEnd(t, m.index + m[0].length);
        // A long word may wrap: each part is a box of its own.
        for (const r of range.getClientRects()) {
          const left = seen ? Math.max(r.left, seen.left) : r.left;
          const right = seen ? Math.min(r.right, seen.right) : r.right;
          if (right - left > 0.5)
            out.push({
              from: start + m.index,
              to: start + m.index + m[0].length,
              left,
              right,
              top: r.top,
              bottom: r.bottom,
            });
        }
      }
    }
    return false;
  });
  return out;
}
