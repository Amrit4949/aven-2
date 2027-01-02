/* Around the pictures and files of the open note: the bar over a chosen picture, the right-press menus, the
   large view, and what the pictures, chips and the Insert menu ask for. */

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Ask } from '../../editor/commands/registry';
import type { FileAsk } from '../../editor/plugins/fileView';
import { insertAsked } from '../../editor/plugins/paste';
import { chosenPicture, type PictureAsk } from '../../editor/plugins/pictureView';
import { isProgram } from '../../shared/files';
import { couldNot } from '../../shared/trouble';
import { useApp } from '../state/app';
import { useHelper, useReady } from '../state/helper';
import { shown } from '../state/shown';
import { openForPicture } from './helperOpen';
import { ask } from '../state/ask';
import { library } from '../state/library';
import { asTrouble } from '../state/trouble';
import { getPicture } from '../state/webPictures';
import { Button, IconButton } from '../ui/controls';
import { Menu, type MenuRow } from '../ui/Menu';
import { pointAnchor, Popover, type Anchor } from '../ui/layers';
import { say } from './pasteHost';
import * as actions from './pictureActions';
import { PictureView, picturesOf, type Shown } from './PictureView';
import { WordsBox } from './WordsBox';

const WIDTHS = [25, 50, 75, 100];

/** Whether the picture at `pos` is an old drawing, whose strokes are kept beside it. */
function useOldDrawing(editor: Editor, pos: number | null): boolean {
  const node = pos === null ? null : editor.state.doc.nodeAt(pos);
  const id = node?.type.name === 'picture' ? (node.attrs.id as string | null) : null;
  const [found, setFound] = useState<{ id: string; old: boolean } | null>(null);
  useEffect(() => {
    if (!id) return undefined;
    let left = false;
    library.drawingOf(id).then(
      (facts) => {
        if (!left) setFound({ id, old: facts !== null });
      },
      () => undefined,
    );
    return () => {
      left = true;
    };
  }, [id]);
  return found?.id === id && found.old;
}

/** Opens the helper's box for one picture. */
type AskAbout = (id: string, pos: number) => void;

/** The rows for one picture, the same in its bar and its menu. */
function rowsFor(
  editor: Editor,
  pos: number,
  readOnly: boolean,
  show: { large: () => void; words: (id: string) => void; ask?: AskAbout },
  done: () => void,
  old = false,
) {
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'picture') return null;
  const { id, src, width, caption } = node.attrs as { id: string; src: string; width: number; caption: string };
  const run = (act: () => void) => () => {
    done();
    act();
  };
  const remove: MenuRow = {
    icon: 'trash',
    label: 'Delete',
    danger: true,
    onPick: run(() => actions.remove(editor, pos, id ?? null)),
  };
  if (!id) {
    const get: MenuRow = { icon: 'globe', label: 'Get it', onPick: run(() => getPicture(editor, src)) };
    return { sizes: [], rows: readOnly ? [] : [get], remove: readOnly ? null : remove };
  }
  const sizes = readOnly
    ? []
    : WIDTHS.map((w) => ({ width: w, on: width === w, pick: run(() => actions.resize(editor, pos, w, id)) }));
  const rows: MenuRow[] = [
    { icon: 'expand', label: 'Look at it large', onPick: run(show.large) },
    ...(readOnly
      ? []
      : ([
          { icon: 'note', label: 'Caption', onPick: run(() => actions.caption(editor, pos)) },
          { icon: 'pen', label: 'Draw on it', onPick: run(() => actions.drawOn(editor, pos)) },
          ...(old
            ? [{ icon: 'drawing', label: 'Edit drawing', onPick: run(() => void actions.editDrawing(editor, pos)) }]
            : []),
        ] as MenuRow[])),
    { icon: 'copy', label: 'Copy', onPick: run(() => void actions.copy(editor, pos)) },
    {
      icon: 'readText',
      label: 'Copy text',
      onPick: run(() => show.words(id)),
      ...(old ? { off: true, why: 'Handwriting cannot be read' } : {}),
    },
    // Only with a key and switched on: else no trace of the helper.
    ...(show.ask && !readOnly && !old
      ? ([{ icon: 'sparkle', label: 'Read with the helper', onPick: run(() => show.ask!(id, pos)) }] as MenuRow[])
      : []),
    { icon: 'bringIn', label: 'Save as…', onPick: run(() => void actions.saveAs(id, caption)) },
  ];
  return { sizes, rows, remove: readOnly ? null : remove };
}

interface Open {
  at: Anchor;
  pos: number;
}
interface FileOpen {
  at: Anchor;
  file: FileAsk;
}

export function PictureTools({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [menu, setMenu] = useState<Open | null>(null);
  const [fileMenu, setFileMenu] = useState<FileOpen | null>(null);
  const [big, setBig] = useState<{ list: Shown[]; at: number } | null>(null);
  const [words, setWords] = useState<{ id: string; over: 'words' | 'picture' } | null>(null);
  const dialog = useApp((s) => s.dialog);
  const set = useApp((s) => s.set);
  const askHelper: AskAbout | undefined = useReady()
    ? (id, pos) => shown.note && openForPicture(editor, shown.note.id, id, pos)
    : undefined;

  useEffect(() => {
    const el = editor.view.dom;
    const look = (pos: number) => {
      setBig(picturesOf(editor, pos));
      useApp.getState().set({ dialog: 'picture' });
    };
    const picture = (e: Event) => {
      const { do: what, pos } = (e as CustomEvent<PictureAsk>).detail;
      if (what === 'large') look(pos);
      else {
        const address = editor.state.doc.nodeAt(pos)?.attrs.src as string | undefined;
        if (address) getPicture(editor, address);
      }
    };
    const file = (e: Event) => {
      const asked = (e as CustomEvent<FileAsk>).detail;
      if (asked.do === 'menu') {
        setFileMenu({ at: pointAnchor(asked.at!.x, asked.at!.y), file: asked });
      } else if (isProgram(asked.name))
        say('A program is not opened from a note. You can save a copy.', {
          label: 'Save a copy',
          run: () => void actions.saveAs(asked.id, asked.name),
        });
      else void actions.openFile(asked.id, asked.name);
    };
    const insert = (e: Event) => {
      const what = (e as CustomEvent<Ask>).detail;
      if (what !== 'picture' && what !== 'file' && what !== 'video') return;
      const asking = () =>
        ask('file.pick', what).catch((err: unknown) => {
          say(couldNot(asTrouble(err).why));
          return null;
        });
      insertAsked(editor, asking, say);
    };
    const context = (e: MouseEvent) => {
      const at = (e.target as Element).closest?.('.pic');
      if (!at || !el.contains(at) || (e.target as Element).closest('textarea')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const pos = editor.view.posAtDOM(at, 0);
      if (editor.state.doc.nodeAt(pos)?.type.name !== 'picture') return;
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
      setMenu({ at: pointAnchor(e.clientX, e.clientY), pos });
    };
    // Heard after the editor has put its own HTML there. A field in the note copies its own words.
    const copied = (e: Event) => {
      if (!(e.target as Element).closest('textarea')) void actions.copyToo(editor);
    };
    el.addEventListener('copy', copied);
    el.addEventListener('cut', copied);
    el.addEventListener('picture-ask', picture);
    el.addEventListener('file-ask', file);
    el.addEventListener('note-ask', insert);
    el.addEventListener('contextmenu', context);
    return () => {
      el.removeEventListener('copy', copied);
      el.removeEventListener('cut', copied);
      el.removeEventListener('picture-ask', picture);
      el.removeEventListener('file-ask', file);
      el.removeEventListener('note-ask', insert);
      el.removeEventListener('contextmenu', context);
    };
  }, [editor]);

  // Gone with the dialog, however it was closed.
  if (big && dialog !== 'picture') setBig(null);
  if (words && dialog !== words.over) setWords(null);
  // Over the large view the box lies on it, and leaves it open.
  const showWords = (id: string) => {
    setWords({ id, over: big ? 'picture' : 'words' });
    if (!big) set({ dialog: 'words' });
  };
  const closeWords = () => {
    setWords(null);
    if (words?.over !== 'words') return;
    set({ dialog: null });
    if (!readOnly) editor.view.focus();
  };
  const close = () => {
    setBig(null);
    set({ dialog: null });
    if (!readOnly) editor.view.focus();
  };
  const large = (pos: number) => () => {
    setBig(picturesOf(editor, pos));
    set({ dialog: 'picture' });
  };
  const menuIsOld = useOldDrawing(editor, menu ? menu.pos : null);
  // The keys go back to the note before a line of a menu acts: else, where they were in no field, Ctrl+Z after it took
  // nothing back.
  const keysBack = () => {
    setMenu(null);
    setFileMenu(null);
    if (!readOnly) editor.view.focus();
  };
  const menuRows =
    menu &&
    rowsFor(editor, menu.pos, readOnly, { large: large(menu.pos), words: showWords, ask: askHelper }, keysBack, menuIsOld); // prettier-ignore
  const file = fileMenu?.file;
  const fileRows: MenuRow[] = file
    ? [
        {
          icon: 'expand',
          label: 'Open',
          off: isProgram(file.name),
          why: 'A program is not opened from a note',
          onPick: () => {
            keysBack();
            void actions.openFile(file.id, file.name);
          },
        },
        {
          icon: 'bringIn',
          label: 'Save as…',
          onPick: () => {
            keysBack();
            void actions.saveAs(file.id, file.name);
          },
        },
      ]
    : [];
  return (
    <>
      {!big && !menu && !words && (
        <PictureBar editor={editor} readOnly={readOnly} large={large} words={showWords} ask={askHelper} />
      )}
      {menu && menuRows && (
        <Popover at={menu.at} onClose={() => setMenu(null)}>
          <Menu
            label="Picture"
            sections={[
              ...(menuRows.sizes.length
                ? [
                    {
                      rows: menuRows.sizes.map((s) => ({ label: `${s.width} % wide`, on: s.on, onPick: s.pick })),
                    },
                  ]
                : []),
              { rows: menuRows.rows },
              ...(menuRows.remove ? [{ rows: [menuRows.remove] }] : []),
            ]}
          />
        </Popover>
      )}
      {fileMenu && (
        <Popover at={fileMenu.at} onClose={() => setFileMenu(null)}>
          <Menu
            label="File"
            sections={[
              { rows: fileRows },
              ...(readOnly
                ? []
                : [
                    {
                      rows: [
                        {
                          icon: 'trash' as const,
                          label: 'Delete',
                          danger: true,
                          onPick: () => {
                            keysBack();
                            actions.remove(editor, fileMenu.file.pos, fileMenu.file.id);
                          },
                        },
                      ],
                    },
                  ]),
            ]}
          />
        </Popover>
      )}
      {big && <PictureView list={big.list} start={big.at} onClose={close} onWords={showWords} />}
      {words && <WordsBox key={words.id} id={words.id} onClose={closeWords} />}
    </>
  );
}

/** The bar over a chosen picture. */
function PictureBar({
  editor,
  readOnly,
  large,
  words,
  ask,
}: {
  editor: Editor;
  readOnly: boolean;
  large: (pos: number) => () => void;
  words: (id: string) => void;
  ask?: AskAbout;
}) {
  const asking = useHelper((s) => s.box !== null);
  const chosen = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const picture = chosenPicture(e.state.selection);
      return picture && e.isFocused ? { pos: picture.pos, attrs: JSON.stringify(picture.node.attrs) } : null;
    },
  });
  // While the helper is asked about something, the bar would stand in its way.
  return chosen && !asking ? (
    <Bar editor={editor} pos={chosen.pos} readOnly={readOnly} show={{ large: large(chosen.pos), words, ask }} />
  ) : null;
}

function Bar({
  editor,
  pos,
  readOnly,
  show,
}: {
  editor: Editor;
  pos: number;
  readOnly: boolean;
  show: { large: () => void; words: (id: string) => void; ask?: AskAbout };
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
    if (!dom) return undefined;
    return autoUpdate(dom, el, () => {
      void computePosition(dom, el, {
        placement: 'top',
        strategy: 'fixed',
        middleware: [offset(8), flip({ padding: 96 }), shift({ padding: 12 })],
      }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' }));
    });
  });
  const old = useOldDrawing(editor, pos);
  const rows = rowsFor(editor, pos, readOnly, show, () => undefined, old);
  if (!rows) return null;
  return (
    <div
      ref={box}
      className="layer select-bar picture-bar"
      role="toolbar"
      aria-label="Chosen picture"
      style={{ position: 'fixed', visibility: 'hidden' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {rows.sizes.length > 0 && (
        <div className="tool-group">
          {rows.sizes.map((s) => (
            <button
              type="button"
              key={s.width}
              className={s.on ? 'tool-size is-on' : 'tool-size'}
              aria-pressed={s.on}
              data-tip={`${s.width} % of the page`}
              onClick={s.pick}
            >
              {s.width}%
            </button>
          ))}
        </div>
      )}
      <div className="tool-group">
        {rows.rows.map((r) => (
          <IconButton
            key={r.label}
            icon={r.icon!}
            label={r.label.replace('…', '')}
            disabled={r.off}
            {...(r.off ? { 'data-tip': r.why } : {})}
            onClick={r.onPick}
          />
        ))}
      </div>
      {rows.remove && (
        <div className="tool-group">
          <Button kind="danger" label="Delete" onClick={rows.remove.onPick} />
        </div>
      )}
    </div>
  );
}
