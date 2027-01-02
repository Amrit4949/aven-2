/* "Outline" in Note options: the headings of the note as a list. A press goes there and opens the folds that hide
   it, for this visit only. */

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { showHere } from '../../editor/plugins/folding';
import { headingsIn, type PlacedHeading } from '../../editor/plugins/headings';
import { useApp } from '../state/app';
import { IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { intoSight } from './intoSight';

export function Outline({ editor, copy }: { editor: Editor; copy?: (pos: number) => void }) {
  const set = useApp((s) => s.set);
  const close = () => set({ dialog: null });
  useLayer(close);
  const box = useDialog();
  const lines = headingsIn(editor.state.doc).filter((h) => h.words);
  const go = ({ pos, size }: PlacedHeading) => {
    close();
    requestAnimationFrame(() => {
      // The part under the heading is what was meant, so its own fold opens too.
      showHere(editor.view, pos + size);
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + size - 1)));
      editor.view.focus();
      intoSight(editor.view.nodeDOM(pos) as Element | null);
    });
  };
  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog outline" role="dialog" aria-modal="true" aria-label="Outline">
        <header className="dialog-head">
          <h2>Outline</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        {!lines.length ? (
          <p className="browse-empty">No headings yet. Ctrl+Shift+1 makes a line into one.</p>
        ) : (
          <ul className="outline-list">
            {lines.map((l, i) => (
              <li key={l.pos}>
                <button
                  type="button"
                  className="menu-row"
                  data-level={l.level}
                  data-first={i === 0 ? '' : undefined}
                  onClick={() => go(l)}
                >
                  <span className="menu-label">{l.words}</span>
                </button>
                {copy && (
                  <IconButton
                    icon="link"
                    small
                    label="Copy link to this heading"
                    onClick={() => {
                      close();
                      copy(l.pos);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
