/* Putting an answer into the note, only when a button is pressed: each press is one step of undo, and one undo
   brings back exactly what was there. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model';
import { TextSelection, type EditorState } from '@tiptap/pm/state';
import type { Asked } from '../../editor/plugins/askedRange';
import { withIds } from '../../editor/openDoc';
import { carries, readable, toMarkdown } from '../../shared/ai/send';
import type { NoteDoc } from '../../shared/doc/types';
import { partOf } from './helperSent';

/** Blocks nothing is put between: an answer goes after them. */
const CLOSED = ['table', 'tableRow', 'tableCell', 'tableHeader', 'details', 'detailsSummary', 'codeBlock'];

/** The blocks of the answer, each with its id before anything is typed (`withIds`). Words that the note cannot hold
    in that shape go in as plain lines. */
function blocksOf(editor: Editor, answer: NoteDoc): Fragment {
  const { schema } = editor.state;
  try {
    const node = schema.nodeFromJSON(withIds(answer));
    node.check();
    return node.content;
  } catch {
    const lines = toMarkdown(answer).split('\n').filter(Boolean);
    const plain = lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));
    return schema.nodeFromJSON(withIds({ type: 'doc', content: plain })).content;
  }
}

/** The end of the block that holds `at`, at the deepest level where the answer may follow it. */
function below(state: EditorState, at: number, content: Fragment): number {
  const $at = state.doc.resolve(at);
  for (let d = $at.depth; d > 0; d -= 1) {
    const parent = $at.node(d - 1);
    if (CLOSED.includes(parent.type.name)) continue;
    const next = $at.index(d - 1) + 1;
    if (parent.canReplace(next, next, content)) return $at.after(d);
  }
  return state.doc.content.size;
}

/** The end of the note, before an empty line that only stands there to be written on. */
function atEnd(doc: PMNode): number {
  const last = doc.lastChild;
  return last && last.type.name === 'paragraph' && !last.content.size ? doc.content.size - last.nodeSize : doc.content.size; // prettier-ignore
}

/** Puts the answer in after `after`: the end of the chosen words, the picture, or null for the end of the note. */
export function insertBelow(editor: Editor, after: number | null, answer: NoteDoc): void {
  const { state } = editor;
  const content = blocksOf(editor, answer);
  // A choice that ends at the start of the next line, as three presses make it, ends in the line before.
  const at = after !== null && state.doc.resolve(after).parentOffset === 0 && after > 0 ? after - 1 : after;
  const place = at === null ? atEnd(state.doc) : below(state, at, content);
  const tr = closeHistory(state.tr).insert(place, content);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(place + content.size, tr.doc.content.size)), -1));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/** Why the answer may not take the place of what was asked about; null when it may. `sent` is what was sent. */
export function cannotReplace(editor: Editor, range: Asked | null, sent: string): string | null {
  const { doc } = editor.state;
  const where = range ?? { from: 0, to: doc.content.size };
  const part = range ? partOf(editor, range) : (editor.getJSON() as NoteDoc);
  const $from = doc.resolve(where.from);
  if (range && $from.parent.type.spec.code) return 'Code is not rewritten. Insert below instead.';
  if (!carries(part))
    return 'What is there holds things an answer cannot carry, such as a comment, a link, a picture or a hidden answer. Insert below instead.';
  if (toMarkdown(readable(part, () => false).doc) !== sent) return 'These words changed since they were sent.';
  return null;
}

export function replace(editor: Editor, range: Asked | null, answer: NoteDoc): void {
  const { state } = editor;
  const content = blocksOf(editor, answer);
  const tr = closeHistory(state.tr);
  if (!range) tr.replaceWith(0, state.doc.content.size, content);
  else {
    const $from = state.doc.resolve(range.from);
    const $to = state.doc.resolve(range.to);
    const inLine = $from.sameParent($to) && $from.parent.isTextblock;
    const [only] = content.content;
    if (inLine && content.childCount === 1 && only!.type.name === 'paragraph')
      tr.replaceWith(range.from, range.to, only!.content);
    else {
      // Whole blocks are replaced by whole blocks; parts of lines are joined with what stands round them.
      const whole = !$from.parentOffset && $to.parentOffset === $to.parent.content.size;
      tr.replaceRange(range.from, range.to, whole || inLine ? new Slice(content, 0, 0) : Slice.maxOpen(content));
    }
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(tr.mapping.map(range?.to ?? 0), tr.doc.content.size)), -1)); // prettier-ignore
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}
