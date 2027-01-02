/* The small button at the end of a heading line while the pointer is over it: "Copy link to this heading". It lies
   beside the note, never in it, and never inside the element the editor is shown in: what is put there is moved away
   when the note view goes, and React then breaks the whole window over it. The keys reach the same by the menu key
   in a heading, and by the Outline. */

import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState } from 'react';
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

/** Where the button of the heading drawn as `h` stands, counted from `from`, an empty line just above the note. */
function placeBy(editor: Editor, h: HTMLElement, from: HTMLElement): At | null {
  const pos = editor.view.posAtDOM(h, 0) - 1;
  const node = editor.state.doc.nodeAt(pos);
  if (node?.type.name !== 'heading' || !wordsOfHeading(node)) return null;
  const end = editor.view.coordsAtPos(pos + node.nodeSize - 1, -1);
  const box = from.getBoundingClientRect();
  const line = h.getBoundingClientRect();
  const after = end.right - box.left + 6 + (h.classList.contains('is-folded') ? DOTS : 0);
  // Never so far that the pointer leaves the heading on its way there; at the page's own edge it may stand beside.
  const most = line.right - box.left - (h.parentElement === editor.view.dom ? 2 : SIZE);
  return { pos, left: Math.min(after, most), top: (end.top + end.bottom) / 2 - box.top - SIZE / 2 };
}

export function HeadingLinkButton({ editor, copy }: { editor: Editor; copy: (pos: number) => void }) {
  const [at, setAt] = useState<At | null>(null);
  const from = useRef<HTMLDivElement>(null);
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
      setAt(from.current && placeBy(editor, h, from.current));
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
  return (
    <div className="heading-link-from" ref={from}>
      {at && (
        <div className="heading-link" style={{ left: at.left, top: at.top }} onMouseDown={(e) => e.preventDefault()}>
          <IconButton icon="link" small label="Copy link to this heading" onClick={() => copy(at.pos)} />
        </div>
      )}
    </div>
  );
}
