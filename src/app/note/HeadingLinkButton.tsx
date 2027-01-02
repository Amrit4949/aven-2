/* The small button at the end of a heading line while the pointer is over it: "Copy link to this heading". It lies
   beside the note, never in it. The keys reach the same by the menu key in a heading, and by the Outline. */

import type { Editor } from '@tiptap/core';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { penKey } from '../../editor/pen/penLayer';
import { wordsOfHeading } from '../../editor/plugins/headings';
import { IconButton } from '../ui/controls';

const SIZE = 24;
/** The "···" of a folded heading stands there first. */
const DOTS = 24;

interface At {
  pos: number;
  left: number;
  top: number;
}

/** Where the button of the heading drawn as `h` stands, in the box that holds the note. */
function placeBy(editor: Editor, h: HTMLElement): At | null {
  const pos = editor.view.posAtDOM(h, 0) - 1;
  const node = editor.state.doc.nodeAt(pos);
  const holder = editor.view.dom.parentElement;
  if (!holder || node?.type.name !== 'heading' || !wordsOfHeading(node)) return null;
  const end = editor.view.coordsAtPos(pos + node.nodeSize - 1, -1);
  const box = holder.getBoundingClientRect();
  const line = h.getBoundingClientRect();
  const after = end.right - box.left + 6 + (h.classList.contains('is-folded') ? DOTS : 0);
  // Never so far that the pointer leaves the heading on its way there; at the page's own edge it may stand beside.
  const most = line.right - box.left - (h.parentElement === editor.view.dom ? 2 : SIZE);
  return { pos, left: Math.min(after, most), top: (end.top + end.bottom) / 2 - box.top - SIZE / 2 };
}

export function HeadingLinkButton({ editor, copy }: { editor: Editor; copy: (pos: number) => void }) {
  const [at, setAt] = useState<At | null>(null);
  useEffect(() => {
    let over: Element | null = null;
    const hide = () => {
      over = null;
      setAt(null);
    };
    const move = (e: PointerEvent) => {
      const target = e.target as Element;
      if (target.closest?.('.heading-link')) return;
      const h = target.closest?.<HTMLElement>('h1,h2,h3');
      // Not while words are chosen by a drag, and not with the pen.
      if (!h || e.buttons || !editor.view.dom.contains(h) || penKey.getState(editor.state)?.on) return hide();
      if (h === over) return;
      over = h;
      setAt(placeBy(editor, h));
    };
    const changed = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (transaction.docChanged) hide();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('keydown', hide, true);
    editor.on('transaction', changed);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('keydown', hide, true);
      editor.off('transaction', changed);
    };
  }, [editor]);
  const holder = editor.view.dom.parentElement;
  if (!at || !holder) return null;
  return createPortal(
    <div className="heading-link" style={{ left: at.left, top: at.top }} onMouseDown={(e) => e.preventDefault()}>
      <IconButton icon="link" small label="Copy link to this heading" onClick={() => copy(at.pos)} />
    </div>,
    holder,
  );
}
