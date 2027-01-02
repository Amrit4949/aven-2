/* What the commands in registry.ts are made of: the letter sizes, the colours used last, and the few shapes many
   commands share. */

import type { Editor } from '@tiptap/core';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import { penKey } from '../pen/penLayer';

export const SIZES = [12, 14, 16, 18, 20, 24, 28, 32];
/** The size of the words at the caret, on the 16 px scale every note uses. */
export function sizeAt(e: Editor): number {
  const own = e.getAttributes('textStyle').size as number | null;
  if (own) return own;
  return e.isActive('heading', { level: 1 })
    ? 24
    : e.isActive('heading', { level: 2 })
      ? 20
      : e.isActive('heading', { level: 3 })
        ? 17
        : 16;
}
export function setSize(e: Editor, size: number | null): void {
  e.view.focus();
  const chain = e.chain().setMark('textStyle', { size: size === 16 && !e.isActive('heading') ? null : size });
  if (e.state.selection.empty) chain.run();
  else chain.removeEmptyTextStyle().run();
}
export const step = (e: Editor, by: 1 | -1) => {
  const now = sizeAt(e);
  const next = by > 0 ? SIZES.find((s) => s > now) : [...SIZES].reverse().find((s) => s < now);
  if (next) setSize(e, next);
};

/** The colours used last: a press on the button uses them, its little arrow offers the others. */
export const last = { highlight: 'yellow', colour: 'red' };

export const mark = (name: string) => ({
  on: (e: Editor) => e.isActive(name),
  can: (e: Editor) => e.can().toggleMark(name),
  run: (e: Editor) => {
    e.view.focus();
    e.commands.toggleMark(name);
  },
});
export const heading = (level: 1 | 2 | 3) => ({
  on: (e: Editor) => e.isActive('heading', { level }),
  can: (e: Editor) => e.can().toggleHeading({ level }) || e.can().clearNodes(), // a bullet leaves its list first
  run: (e: Editor) => {
    e.view.focus();
    e.commands.toggleHeading({ level });
  },
});
/** Some commands need an answer first (a link's address, a comment's words). The note view listens and shows the box. */
export type Ask = 'link' | 'comment' | 'picture' | 'file' | 'recording' | 'video';
export const ask = (e: Editor, what: Ask) => {
  e.view.dom.dispatchEvent(new CustomEvent<Ask>('note-ask', { bubbles: true, detail: what }));
};
/** As it is written in the notes: "22 December 2026". */
export const today = (at = new Date()): string =>
  at.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
/** A comment is put on chosen words, also on all of them (Ctrl+A), and words in code take none. */
export const commentable = (e: Editor) => {
  const { selection } = e.state;
  const words = selection instanceof TextSelection || selection instanceof AllSelection;
  return words && !selection.empty && e.can().setMark('comment', { id: '' });
};
/** The box of a to-do is pressed with the mouse; this is its key, since Tab sets the line further in there. */
export const ticking = {
  can: (e: Editor) => e.isActive('taskItem'),
  run: (e: Editor) => {
    e.view.focus();
    e.commands.updateAttributes('taskItem', { checked: !e.getAttributes('taskItem').checked });
  },
};
export const inList = (e: Editor) => (e.isActive('taskItem') ? 'taskItem' : 'listItem');
/** After a press in a menu the keys go back into the note, so that Ctrl+Z is heard. While the pen is on, its
    own keys are heard wherever they are. */
export const keysBack = (e: Editor) => {
  if (!penKey.getState(e.state)?.on) e.view.focus();
};
