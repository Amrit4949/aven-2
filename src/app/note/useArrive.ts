/* What is to be done once a note is open: light the words of a search, go to a heading a link points at, or back to
   where such a link was pressed. None of it changes the note. */

import type { Editor } from '@tiptap/core';
import { useEffect } from 'react';
import { findKey, type FindAsk } from '../../editor/plugins/find';
import { showHere } from '../../editor/plugins/folding';
import { headingsIn } from '../../editor/plugins/headings';
import { intoFrame } from '../../editor/plugins/wideTable';
import { findHeading } from '../../shared/doc/headings';
import { parseQuery } from '../../shared/search/parse';
import { useApp } from '../state/app';
import { intoSight } from './intoSight';
import { bring, toTop } from './toTop';

/** Brings the heading at `at` to the top, its folds and its own opened for this visit. */
export function goToHeading(editor: Editor, at: number): void {
  const pane = editor.view.dom.closest<HTMLElement>('.note-scroll');
  const node = editor.state.doc.nodeAt(at);
  if (!pane || !node) return;
  // The part under it is what was meant, so its own fold opens too.
  showHere(editor.view, at + node.nodeSize);
  // Found again by its id each time: words put in above it move it.
  const bid = String(node.attrs.bid ?? '');
  // In a table wider than the page its cell may be out of the frame's sight.
  intoFrame(editor.view.nodeDOM(at) as Element | null);
  const now = () => (bid ? (headingsIn(editor.state.doc).find((h) => h.bid === bid)?.pos ?? null) : at);
  toTop(pane, () => {
    const pos = now();
    return pos === null ? null : (editor.view.nodeDOM(pos) as Element | null);
  });
}

/** `open` is the note that stands in the editor now. */
export function useArrive(editor: Editor, open: string | undefined): void {
  const arrive = useApp((s) => s.arrive);
  useEffect(() => {
    if (!arrive || arrive.id !== open) return;
    useApp.getState().set({ arrive: null });
    const pane = editor.view.dom.closest<HTMLElement>('.note-scroll');
    if (!pane) return;
    if (arrive.scroll !== undefined) {
      const { scroll } = arrive;
      bring(pane, () => scroll, false);
    } else if (arrive.find) {
      const { words, phrases } = parseQuery(arrive.find);
      const sought = [...words, ...phrases];
      if (!sought.length) return;
      const ask: FindAsk = { do: 'look', words: sought, exact: false, lit: true, near: 0 };
      editor.view.dispatch(editor.state.tr.setMeta(findKey, ask));
      const at = findKey.getState(editor.state)?.hits[0]?.from;
      if (at === undefined) return;
      showHere(editor.view, at + 1);
      intoSight(editor.view.dom.querySelector('.find-hit.is-at'));
    } else if (arrive.anchor) {
      const found = findHeading(headingsIn(editor.state.doc), arrive.anchor);
      // A heading that is gone: the note opens at its top.
      if (found) goToHeading(editor, found.pos);
      else bring(pane, () => 0, true);
    }
  }, [editor, open, arrive]);
}
