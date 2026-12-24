/* The strip over a note: panes, where the note lives (press to move it), and what can be done with it. */

import type { Editor } from '@tiptap/core';
import { useState } from 'react';
import type { Note, PageLook } from '../../main/library/library';
import { ALL, inNotebook, useApp } from '../state/app';
import { library } from '../state/library';
import { moveToTrash, restore } from '../state/trash';
import { Button, IconButton, Menu, Segmented, Stepper, type MenuRow } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';
import { useWindowSize } from '../ui/useWindowSize';

interface Props {
  editor: Editor;
  note: Note;
  change: (part: { page?: PageLook }) => void;
  reload: () => Promise<void>;
  /** Writes a new note into the library before something is done to it. */
  write: () => Promise<void>;
}
const NOTE_SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28];

/** The note's own text size, one step up or down. */
export function nextNoteSize(now: number, by: 1 | -1): number {
  return (by > 0 ? NOTE_SIZES.find((s) => s > now) : NOTE_SIZES.findLast((s) => s < now)) ?? now;
}

export function TopBar({ editor, note, change, reload, write }: Props) {
  const { look, full, notebooks, setLook, set, go } = useApp();
  const place = useApp((s) => s.spot.place);
  const small = useWindowSize() === 'small';
  const move = useMenu();
  const more = useMenu();
  const notebook = notebooks.find((b) => b.id === note.notebookId);
  return (
    <header className="note-top">
      {small && <IconButton icon="listPane" label="Back to the list" onClick={() => go(place)} />}
      {!small && !full && (
        <IconButton
          icon="listPane"
          label={look.listOpen ? 'Hide the list' : 'Show the list'}
          keys="Ctrl+\"
          onClick={() => setLook({ listOpen: !look.listOpen })}
        />
      )}
      {!small && (
        <IconButton
          icon={full ? 'shrink' : 'expand'}
          label={full ? 'Leave full screen' : 'Full screen'}
          keys="Ctrl+Shift+F"
          onClick={() => set({ full: !full })}
        />
      )}
      <button
        type="button"
        className="crumb"
        onClick={move.toggle}
        disabled={note.trashedAt !== null}
        data-tip={note.trashedAt === null ? 'Move to another notebook' : 'Restore the note to move it'}
      >
        <Icon name="notebook" size={16} />
        <span>{notebook?.name ?? 'Inbox'}</span>
        <Icon name="down" size={14} />
      </button>
      <span className="crumb-title">{note.title || note.firstLine || 'Untitled'}</span>
      <span className="grow" />
      {note.pinnedAt !== null && (
        <span className="chip">
          <Icon name="pin" size={14} />
          Pinned
        </span>
      )}
      <IconButton icon="more" label="Note options" onClick={more.toggle} />
      {move.anchor && (
        <Popover at={move.anchor} onClose={move.close}>
          <MoveMenu
            note={note}
            write={write}
            done={async () => {
              move.close();
              await reload();
            }}
          />
        </Popover>
      )}
      {more.anchor && (
        <Popover at={more.anchor} onClose={more.close} placement="bottom-end">
          <NoteMenu editor={editor} note={note} change={change} reload={reload} write={write} close={more.close} />
        </Popover>
      )}
    </header>
  );
}

function MoveMenu({ note, write, done }: { note: Note; write: () => Promise<void>; done: () => Promise<void> }) {
  const notebooks = useApp((s) => s.notebooks);
  const spaces = useApp((s) => s.spaces);
  const rows = (list: typeof notebooks): MenuRow[] =>
    list.map((b) => ({
      icon: 'notebook',
      label: b.name,
      on: b.id === note.notebookId,
      onPick: () =>
        void write()
          .then(() => library.move([note.id], b.id))
          .then(done),
    }));
  return (
    <Menu
      label="Move to"
      sections={[
        { title: 'Move to', rows: rows(notebooks.filter((b) => !b.spaceId)) },
        ...spaces
          .map((s) => ({ title: s.name, rows: rows(notebooks.filter((b) => b.spaceId === s.id)) }))
          .filter((s) => s.rows.length),
      ]}
    />
  );
}

function NoteMenu({ editor, note, change, reload, write, close }: Props & { close: () => void }) {
  const [tab, setTab] = useState<'actions' | 'look'>('actions');
  const { notebooks, set } = useApp();
  const page = note.page;
  const size = page.size ?? 16;
  const act =
    (run: () => Promise<unknown> | void): (() => void) =>
    () => {
      void Promise.resolve(run()).then(reload);
      close();
    };
  const trash = async () => {
    const home = notebooks.find((b) => b.id === note.notebookId);
    await moveToTrash(note.id, home ? inNotebook(home) : ALL);
  };
  const trashed = note.trashedAt !== null;
  const folding: MenuRow[] = [
    { icon: 'toggle', label: 'Fold all headings', onPick: act(() => void editor.commands.foldAll(true)) },
    { icon: 'toggle', label: 'Open all headings', onPick: act(() => void editor.commands.foldAll(false)) },
  ];
  return (
    <div className="box note-menu">
      {!trashed && (
        <Segmented
          label="Note options"
          value={tab}
          options={[
            { id: 'actions', label: 'Actions' },
            { id: 'look', label: 'Appearance' },
          ]}
          onPick={setTab}
        />
      )}
      {tab === 'actions' ? (
        <Menu
          label="Actions"
          className="menu-flat"
          sections={
            trashed
              ? [
                  { rows: [{ icon: 'back', label: 'Restore', onPick: act(() => restore([note.id])) }] },
                  { rows: folding },
                ]
              : [
                  {
                    rows: [
                      {
                        icon: 'pin',
                        label: note.pinnedAt ? 'Unpin' : 'Pin to the sidebar',
                        onPick: act(() => write().then(() => library.pin([note.id], !note.pinnedAt))),
                      },
                      ...folding,
                      {
                        icon: 'history',
                        label: 'History',
                        onPick: () => {
                          close();
                          set({ dialog: 'history' });
                        },
                      },
                    ],
                  },
                  { rows: [{ icon: 'trash', label: 'Move to trash', danger: true, onPick: act(trash) }] },
                ]
          }
        />
      ) : (
        <div className="settings-rows">
          <label className="row">
            <span>Text size</span>
            <Stepper
              value={size}
              label="Text size"
              onStep={(by) => change({ page: { ...page, size: nextNoteSize(size, by) } })}
            />
          </label>
          <div className="row">
            <span>Page width</span>
            <Segmented
              label="Page width"
              value={page.width ?? 'standard'}
              options={[
                { id: 'standard', label: 'Standard' },
                { id: 'wide', label: 'Wide' },
              ]}
              onPick={(width) => change({ page: { ...page, width } })}
            />
          </div>
          <div className="row">
            <span>Paper</span>
            <Segmented
              label="Paper"
              value={page.paper ?? 'blank'}
              options={[
                { id: 'blank', label: 'Blank' },
                { id: 'ruled', label: 'Ruled' },
                { id: 'grid', label: 'Grid' },
              ]}
              onPick={(paper) => change({ page: { ...page, paper } })}
            />
          </div>
          <div className="row">
            <span>Font</span>
            <Segmented
              label="Font"
              value={page.font ?? 'sans'}
              options={[
                { id: 'sans', label: 'Sans' },
                { id: 'serif', label: 'Serif' },
                { id: 'mono', label: 'Mono' },
              ]}
              onPick={(font) => change({ page: { ...page, font } })}
            />
          </div>
          {size !== 16 && (
            <Button
              kind="quiet"
              label="Back to the usual text size"
              onClick={() => change({ page: { ...page, size: 16 } })}
            />
          )}
        </div>
      )}
    </div>
  );
}
