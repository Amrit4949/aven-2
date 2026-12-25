/* One press, one undo. Typing is grouped into short runs, but every command
   (a table border, a colour, a fold, a paste) is a step of its own: it never
   joins the typing before it, and the typing after it never joins it. */

import { Extension } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';

/** True for letters typed or deleted inside one line, by the keys or by an input method. */
export function isTyping(tr: Transaction): boolean {
  if (tr.getMeta('paste') || tr.getMeta('uiEvent') || !tr.steps.length) return false;
  return tr.steps.every((step, i) => {
    if (!(step instanceof ReplaceStep)) return false;
    const { content, openStart, openEnd } = step.slice;
    if (openStart || openEnd || content.childCount > 1 || (content.firstChild && !content.firstChild.isText))
      return false;
    const $from = tr.docs[i]!.resolve(step.from);
    return $from.parent.isTextblock && step.to <= $from.end();
  });
}

export const UndoSteps = Extension.create<object, { typing: boolean }>({
  name: 'undoSteps',
  addStorage: () => ({ typing: false }),
  dispatchTransaction({ transaction, next }) {
    // 'joined': the second half of one press, as when a stroke makes a box for itself.
    if (transaction.docChanged && transaction.getMeta('addToHistory') !== false && !transaction.getMeta('joined')) {
      const typing = isTyping(transaction);
      if (!typing || !this.storage.typing) closeHistory(transaction);
      this.storage.typing = typing;
    }
    next(transaction);
  },
});
