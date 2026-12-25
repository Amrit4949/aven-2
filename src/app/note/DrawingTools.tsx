/* Around the drawing boxes of the open note: the bar over a chosen box, and its menu by the right button, also
   while the pen is on. Looking, copying and saving change nothing; every change is one step of undo. */

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { NodeSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { boxAt } from '../../editor/pen/boxes';
import { penKey } from '../../editor/pen/penLayer';
import { boxPng, pngBytes, type BoxLook } from '../../editor/plugins/drawingPicture';
import { findBox } from '../../editor/plugins/drawingView';
import { PAPERS, type Paper } from '../../shared/ink/box';
import { couldNot } from '../../shared/trouble';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Button, IconButton } from '../ui/controls';
import { Menu, type MenuRow } from '../ui/Menu';
import { pointAnchor, Popover, type Anchor } from '../ui/layers';
import { say } from './pasteHost';

const NAMES: Record<Paper, string> = { blank: 'Blank', ruled: 'Ruled', grid: 'Grid' };
const failed = (e: unknown) => say(couldNot(asTrouble(e).why));

/** One change to the box, as a step of undo of its own. A chosen box stays chosen. */
function change(editor: Editor, bid: string, attrs: Partial<BoxLook> | null): void {
  const box = findBox(editor.state.doc, bid);
  if (!box) return;
  const tr = closeHistory(editor.state.tr);
  if (attrs) {
    tr.setNodeMarkup(box.pos, null, { ...box.node.attrs, ...attrs });
    if (editor.state.selection instanceof NodeSelection && editor.state.selection.from === box.pos)
      tr.setSelection(NodeSelection.create(tr.doc, box.pos));
  } else tr.delete(box.pos, box.pos + box.node.nodeSize).scrollIntoView();
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
  if (!penKey.getState(editor.state)?.on) editor.view.focus();
}

async function copy(look: BoxLook): Promise<void> {
  try {
    const address = boxPng(look);
    // A picture everywhere, also in a note: the box itself is copied with Ctrl+C.
    await ask('clip.picture', pngBytes(address), `<img src="${address}" alt="Drawing" width="600">`);
    say('Picture copied');
  } catch (e) {
    failed(e);
  }
}
async function save(look: BoxLook): Promise<void> {
  try {
    if (await ask('file.export', pngBytes(boxPng(look)), 'Drawing.png')) say('Saved');
  } catch (e) {
    failed(e);
  }
}

function rowsFor(editor: Editor, bid: string, readOnly: boolean, done: () => void) {
  const box = findBox(editor.state.doc, bid);
  if (!box) return null;
  const look = box.node.attrs as unknown as BoxLook;
  const run = (act: () => void) => () => {
    done();
    act();
  };
  const papers = readOnly
    ? []
    : PAPERS.map((paper) => ({
        paper,
        on: look.paper === paper,
        pick: run(() => change(editor, bid, { paper })),
      }));
  const clear: MenuRow = {
    icon: 'eraser',
    label: 'Clear',
    danger: true,
    off: !look.ink.length,
    why: 'Nothing is drawn in it',
    onPick: run(() => change(editor, bid, { ink: [] })),
  };
  const rows: MenuRow[] = [
    { icon: 'copy', label: 'Copy as picture', onPick: run(() => void copy(look)) },
    { icon: 'bringIn', label: 'Save as picture…', onPick: run(() => void save(look)) },
  ];
  // What destroys stands last, in red and in words.
  const remove: MenuRow = {
    icon: 'trash',
    label: 'Delete',
    danger: true,
    onPick: run(() => change(editor, bid, null)),
  };
  return { papers, rows, destroys: readOnly ? [] : [clear, remove] };
}

export function DrawingTools({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [menu, setMenu] = useState<{ at: Anchor; bid: string } | null>(null);
  const chosen = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection } = e.state;
      if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'drawing') return null;
      if (!e.isFocused || penKey.getState(e.state)?.on) return null;
      return { bid: String(selection.node.attrs.bid), attrs: `${selection.node.attrs.paper}` };
    },
  });
  useEffect(() => {
    // The holder, not the note: while the pen is on, the sheet over the note takes the press.
    const el = editor.view.dom.parentElement!;
    const context = (e: MouseEvent) => {
      const at = boxAt(editor.view, e.clientX, e.clientY);
      if (!at) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const box = findBox(editor.state.doc, at.bid);
      if (!box) return;
      if (!penKey.getState(editor.state)?.on)
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, box.pos)));
      setMenu({ at: pointAnchor(e.clientX, e.clientY), bid: at.bid });
    };
    el.addEventListener('contextmenu', context, true);
    return () => el.removeEventListener('contextmenu', context, true);
  }, [editor]);

  const rows = menu && rowsFor(editor, menu.bid, readOnly, () => setMenu(null));
  return (
    <>
      {!menu && chosen && <Bar editor={editor} bid={chosen.bid} readOnly={readOnly} />}
      {menu && rows && (
        <Popover at={menu.at} onClose={() => setMenu(null)}>
          <Menu
            label="Drawing"
            sections={[
              ...(rows.papers.length
                ? [{ rows: rows.papers.map((p) => ({ label: `${NAMES[p.paper]} paper`, on: p.on, onPick: p.pick })) }]
                : []),
              { rows: rows.rows },
              ...(rows.destroys.length ? [{ rows: rows.destroys }] : []),
            ]}
          />
        </Popover>
      )}
    </>
  );
}

/** The bar over a chosen box. */
function Bar({ editor, bid, readOnly }: { editor: Editor; bid: string; readOnly: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const dom = editor.view.dom.querySelector<HTMLElement>(`.drawing[data-bid="${bid}"]`);
    if (!dom) return undefined;
    return autoUpdate(dom, el, () => {
      void computePosition(dom, el, {
        placement: 'top',
        strategy: 'fixed',
        middleware: [offset(8), flip({ padding: 96 }), shift({ padding: 12 })],
      }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' }));
    });
  });
  const rows = rowsFor(editor, bid, readOnly, () => undefined);
  if (!rows) return null;
  return (
    <div
      ref={box}
      className="layer select-bar drawing-bar"
      role="toolbar"
      aria-label="Chosen drawing"
      style={{ position: 'fixed', visibility: 'hidden' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {rows.papers.length > 0 && (
        <div className="tool-group">
          {rows.papers.map((p) => (
            <button
              type="button"
              key={p.paper}
              className={p.on ? 'tool-size is-on' : 'tool-size'}
              aria-pressed={p.on}
              data-tip={`${NAMES[p.paper]} paper`}
              onClick={p.pick}
            >
              {NAMES[p.paper]}
            </button>
          ))}
        </div>
      )}
      <div className="tool-group">
        {rows.rows.map((r) => (
          <IconButton key={r.label} icon={r.icon!} label={r.label.replace('…', '')} onClick={r.onPick} />
        ))}
      </div>
      {rows.destroys.length > 0 && (
        <div className="tool-group">
          {rows.destroys.map((r) => (
            <Button
              key={r.label}
              kind="danger"
              label={r.label}
              disabled={r.off}
              {...(r.off ? { 'data-tip': r.why } : {})}
              onClick={r.onPick}
            />
          ))}
        </div>
      )}
    </div>
  );
}
