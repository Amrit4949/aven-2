/* The strip over a note: panes, where the note lives (press to move it), and what can be done with it. */

import type { Editor } from '@tiptap/core';
import { useState } from 'react';
import type { Note, PageLook } from '../../main/library/library';
import { readFacts } from '../../shared/doc/read';
import type { NoteDoc } from '../../shared/doc/types';
import { NOTE_SIZES, nextSpacing, spacingOf, spacingWords } from '../../shared/doc/look';
import { ALL, inNotebook, useApp } from '../state/app';
import { duplicateNote, moveNotes, pinNotes, restoreNotes } from '../state/actions';
import { moveToTrash } from '../state/trash';
import { usualSize } from '../state/writing';
import { Button, IconButton, Segmented, Stepper } from '../ui/controls';
import { Menu, type MenuRow } from '../ui/Menu';
import { MovePicker } from '../ui/pickers';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';
import { useWindowSize } from '../ui/useWindowSize';
import { copyLink } from './copyLink';
import { chosenRange, openHelper } from './helperOpen';
import { useReady } from '../state/helper';
import { printNote } from '../print/open';
import { useExport } from '../export/run';
import { answerTables } from '../../editor/commands/answers';
import { COMMANDS } from '../../editor/commands/registry';

interface Props {
  editor: Editor;
  note: Note;
  change: (part: { page?: PageLook }) => void;
  reload: () => Promise<void>;
  /** Writes a new note into the library before something is done to it. */
  write: () => Promise<void>;
  /** Opens the find bar. */
  find: () => void;
}

/** The note's own text size, one step up or down. */
export function nextNoteSize(now: number, by: 1 | -1): number {
  return (by > 0 ? NOTE_SIZES.find((s) => s > now) : NOTE_SIZES.findLast((s) => s < now)) ?? now;
}

export function TopBar({ editor, note, change, reload, write, find }: Props) {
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
          <MovePicker
            current={note.notebookId}
            onPick={(to) => {
              move.close();
              void write()
                .then(() => moveNotes([note.id], to))
                .then(reload);
            }}
          />
        </Popover>
      )}
      {more.anchor && (
        <Popover at={more.anchor} onClose={more.close} placement="bottom-end">
          <NoteMenu
            editor={editor}
            note={note}
            change={change}
            reload={reload}
            write={write}
            find={find}
            close={more.close}
          />
        </Popover>
      )}
    </header>
  );
}

function NoteMenu({ editor, note, change, reload, write, find, close }: Props & { close: () => void }) {
  const [tab, setTab] = useState<'actions' | 'look'>('actions');
  const { notebooks, set } = useApp();
  const page = note.page;
  const size = page.size ?? 16;
  const spacing = spacingOf(page);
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
  const finding: MenuRow = {
    icon: 'search',
    label: 'Find in this note',
    keys: 'Ctrl+F',
    onPick: () => {
      close();
      find();
    },
  };
  const outline: MenuRow = {
    icon: 'heading',
    label: 'Outline',
    onPick: () => {
      close();
      set({ dialog: 'outline' });
    },
  };
  const comments: MenuRow = {
    icon: 'comment',
    label: 'Comments',
    onPick: () => {
      close();
      set({ dialog: 'comments' });
    },
  };
  const ready = useReady();
  const askRows: MenuRow[] = ready
    ? [
        {
          icon: 'sparkle',
          label: chosenRange(editor) ? 'Ask about the chosen words' : 'Ask about this note',
          keys: 'Ctrl+J',
          onPick: () => {
            close();
            void write().then(() => openHelper(editor, note.id, true));
          },
        },
      ]
    : [];
  const tables = answerTables(editor.state.doc).length;
  const printRow: MenuRow = {
    icon: 'print',
    label: 'Print or save as PDF',
    keys: 'Ctrl+P',
    onPick: () => {
      close();
      void write().then(() => printNote(note.id));
    },
  };
  const exportRow: MenuRow = {
    icon: 'export',
    label: 'Export as Markdown',
    onPick: () => {
      close();
      void write().then(() => useExport.getState().markdown({ note: note.id }));
    },
  };
  const answerRows: MenuRow[] =
    tables && !trashed
      ? [
          {
            icon: COMMANDS.answerTables.icon,
            label: `${COMMANDS.answerTables.label} (${tables})`,
            wrap: true,
            onPick: () => {
              close();
              COMMANDS.answerTables.run(editor);
            },
          },
        ]
      : [];
  /** Only where the note has pen marks: a note without them is not made longer by two rows that do nothing. */
  const penRows: MenuRow[] = [COMMANDS.hideMarks, COMMANDS.clearMarks]
    .filter((c) => c.can(editor))
    .map((c) => ({
      icon: c.icon,
      label: c.id === 'hideMarks' && c.on!(editor) ? 'Show pen marks' : c.label,
      onPick: () => {
        close();
        c.run(editor);
      },
    }));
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
                  { rows: [{ icon: 'back', label: 'Restore', onPick: act(() => restoreNotes([note.id])) }] },
                  { rows: [finding, outline, comments, ...penRows, ...folding, printRow, exportRow] },
                ]
              : [
                  {
                    rows: [
                      {
                        icon: 'pin',
                        label: note.pinnedAt ? 'Unpin' : 'Pin to the sidebar',
                        onPick: act(() => write().then(() => pinNotes([note.id], !note.pinnedAt))),
                      },
                      {
                        icon: 'copy',
                        label: 'Duplicate',
                        onPick: () => {
                          close();
                          void write().then(() => duplicateNote(note.id));
                        },
                      },
                      ...askRows,
                      finding,
                      outline,
                      comments,
                      {
                        icon: 'link',
                        label: 'Copy a link',
                        onPick: () => {
                          close();
                          const name =
                            note.title.trim() || readFacts(editor.getJSON() as NoteDoc).firstLine.trim() || 'Untitled';
                          void write().then(() => copyLink(note.id, name));
                        },
                      },
                      ...answerRows,
                      ...penRows,
                      ...folding,
                      printRow,
                      exportRow,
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
              can={(by) => nextNoteSize(size, by) !== size}
            />
          </label>
          <label className="row">
            <span>Letter spacing</span>
            <Stepper
              value={spacing}
              show={spacingWords(spacing)}
              label="Letter spacing"
              onStep={(by) => change({ page: { ...page, spacing: nextSpacing(spacing, by) } })}
              can={(by) => nextSpacing(spacing, by) !== spacing}
            />
          </label>
          <div className="row">
            <span>Room between blocks</span>
            <Segmented
              label="Room between blocks"
              value={page.room === 'more' ? 'more' : 'usual'}
              options={[
                { id: 'usual', label: 'Usual' },
                { id: 'more', label: 'More' },
              ]}
              onPick={(room) => {
                const { room: _, ...rest } = page;
                change({ page: room === 'more' ? { ...rest, room } : rest });
              }}
            />
          </div>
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
          {page.size !== undefined && size !== usualSize() && (
            <Button
              kind="quiet"
              label="Back to the usual text size"
              onClick={() => change({ page: { ...page, size: usualSize() } })}
            />
          )}
        </div>
      )}
    </div>
  );
}
