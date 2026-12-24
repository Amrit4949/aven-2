/* What is to be done once a note is open: light the words of a search, or go to a heading a link points at.
   Neither changes the note. */

import type { Editor } from '@tiptap/core';
import { useEffect } from 'react';
import { findKey, type FindAsk } from '../../editor/plugins/find';
import { showHere } from '../../editor/plugins/folding';
import { parseQuery } from '../../shared/search/parse';
import { useApp } from '../state/app';
import { intoSight } from './intoSight';

/** The place of the heading a link names: by its id, or by its words as old links do. */
function headingAt(editor: Editor, anchor: string): number | null {
  let byWords: number | null = null;
  let byId: number | null = null;
  const words = anchor.normalize('NFC').toLowerCase().trim();
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return !node.isTextblock;
    if (node.attrs.bid === anchor) byId ??= pos;
    if (node.textContent.normalize('NFC').toLowerCase().trim() === words) byWords ??= pos;
    return false;
  });
  return byId ?? byWords;
}

/** `open` is the note that stands in the editor now. */
export function useArrive(editor: Editor, open: string | undefined): void {
  const arrive = useApp((s) => s.arrive);
  useEffect(() => {
    if (!arrive || arrive.id !== open) return;
    useApp.getState().set({ arrive: null });
    let at: number | null = null;
    let shown = '';
    if (arrive.find) {
      const { words, phrases } = parseQuery(arrive.find);
      const sought = [...words, ...phrases];
      if (sought.length) {
        const ask: FindAsk = { do: 'look', words: sought, exact: false, lit: true, near: 0 };
        editor.view.dispatch(editor.state.tr.setMeta(findKey, ask));
        at = findKey.getState(editor.state)?.hits[0]?.from ?? null;
        shown = '.find-hit.is-at';
      }
    } else if (arrive.anchor) {
      at = headingAt(editor, arrive.anchor);
    }
    if (at === null) return;
    // At a heading: the part under it is what was meant, so its own fold opens too.
    const inside = arrive.anchor ? at + (editor.state.doc.nodeAt(at)?.nodeSize ?? 1) : at + 1;
    showHere(editor.view, inside);
    const el = shown ? editor.view.dom.querySelector(shown) : (editor.view.nodeDOM(at) as Element | null);
    intoSight(el);
  }, [editor, open, arrive]);
}
