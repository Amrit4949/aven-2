/* An AI app's change in the note that is open: as one step, which Ctrl+Z takes back. Only what differs is changed, so
   the caret stays where it is and the owner's own steps of undo stay as they were. */

import { closeHistory } from '@tiptap/pm/history';
import type { Node, Schema } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { EditorState } from '@tiptap/pm/state';
import { matched } from '../shared/agent/merge';
import { keyOf } from '../shared/agent/norm';
import { WITH_ID } from '../shared/doc/ids';
import type { DocNode, NoteDoc } from '../shared/doc/types';

/** Marks a transaction as an app's: it is no typing of the owner's, and is written by the app's change. */
export const AGENT = 'aven-agent';

const sameAttrs = (a: Node, b: Node) =>
  JSON.stringify({ ...a.attrs, bid: null }) === JSON.stringify({ ...b.attrs, bid: null });

/** Turns the node at `pos` into `next`, changing as little as it can. The block's own id stays. */
function refine(tr: Transaction, pos: number, old: Node, next: Node): void {
  if (old.type === next.type) {
    const attrs = WITH_ID.includes(next.type.name)
      ? { ...next.attrs, bid: old.attrs.bid ?? next.attrs.bid }
      : next.attrs;
    if (old.isTextblock) {
      const start = old.content.findDiffStart(next.content);
      if (start !== null) {
        const end = old.content.findDiffEnd(next.content)!;
        let { a, b } = end;
        const overlap = start - Math.min(a, b);
        if (overlap > 0) [a, b] = [a + overlap, b + overlap];
        tr.replaceWith(pos + 1 + start, pos + 1 + a, next.content.cut(start, b));
      }
      if (!sameAttrs(old, next)) tr.setNodeMarkup(pos, null, attrs, old.marks);
      return;
    }
    if (!old.isAtom && old.childCount === next.childCount && old.childCount) {
      // From the last child back, so that the places before stay where they are.
      let at = pos + old.nodeSize - 1;
      for (let i = old.childCount - 1; i >= 0; i -= 1) {
        at -= old.child(i).nodeSize;
        refine(tr, at, old.child(i), next.child(i));
      }
      if (!sameAttrs(old, next)) tr.setNodeMarkup(pos, null, attrs);
      return;
    }
    tr.replaceWith(pos, pos + old.nodeSize, next.type.create(attrs, next.content, next.marks));
    return;
  }
  tr.replaceWith(pos, pos + old.nodeSize, next);
}

/** `base`: the note as the library holds it, which the editor shows (with ids of its own, and maybe an empty line
    more at the end); `next`: as it is to be. Null: the editor shows other words, and nothing is to be done. */
export function applyChange(state: EditorState, base: NoteDoc, next: NoteDoc): Transaction | null {
  const schema: Schema = state.schema;
  const cur = state.doc;
  const wanted = schema.nodeFromJSON(next);
  const had = schema.nodeFromJSON(base);
  if (cur.childCount < had.childCount) return null;
  for (let i = 0; i < had.childCount; i += 1)
    if (cur.child(i).type !== had.child(i).type || cur.child(i).textContent !== had.child(i).textContent) return null;

  const key = (n: DocNode) => keyOf(n, schema);
  const same = matched(base.content.map(key), next.content.map(key));
  const hunks: { from: number; to: number; put: Node[] }[] = [];
  let [i, j] = [0, 0];
  for (const [a, b] of [...same, [base.content.length, next.content.length] as [number, number]]) {
    if (a > i || b > j) {
      const put: Node[] = [];
      for (let k = j; k < b; k += 1) put.push(wanted.child(k));
      hunks.push({ from: i, to: a, put });
    }
    [i, j] = [a + 1, b + 1];
  }
  const startOf = (index: number) => {
    let at = 0;
    for (let k = 0; k < index; k += 1) at += cur.child(k).nodeSize;
    return at;
  };
  const tr = closeHistory(state.tr);
  // From the end back, so that the places before a change stay where they are.
  for (const { from, to, put } of hunks.reverse()) {
    if (to - from === put.length) {
      for (let k = put.length - 1; k >= 0; k -= 1) refine(tr, startOf(from + k), cur.child(from + k), put[k]!);
    } else tr.replaceWith(startOf(from), startOf(to), put);
  }
  // What an app writes, or "Undo" puts back, stays as it is: a bare address is not made a link.
  return tr.setMeta(AGENT, true).setMeta('preventAutolink', true);
}
