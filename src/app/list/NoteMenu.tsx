/* What can be done with notes: the menu of a row in the list, of the chosen notes together and of a pinned
   note in the sidebar. */

import { useState } from 'react';
import type { NoteHead } from '../../main/library/library';
import { addTag, duplicateNote, moveNotes, pinNotes, restoreNotes, trashNotes } from '../state/actions';
import { useApp } from '../state/app';
import { Menu, type MenuRow } from '../ui/Menu';
import { MovePicker, TagPicker } from '../ui/pickers';

interface Props {
  /** The notes it is about; `notes` are those of them whose rows are loaded. */
  ids: string[];
  notes: NoteHead[];
  onOpen?: (() => void) | undefined;
  /** In the list of the trash: there the only thing to do is to bring notes back. */
  trash?: boolean;
  close: () => void;
}

export function NoteMenu({ ids, notes, onOpen, trash, close }: Props) {
  const [page, setPage] = useState<'main' | 'move' | 'tag'>('main');
  const set = useApp((s) => s.set);
  const one = ids.length === 1 ? notes[0] : undefined;
  const pick =
    (run: () => void): (() => void) =>
    () => {
      close();
      run();
    };
  if (page === 'move')
    return (
      <MovePicker
        current={one?.notebookId ?? null}
        onPick={(to) => {
          close();
          set({ chosen: [] });
          void moveNotes(ids, to);
        }}
      />
    );
  if (page === 'tag') return <TagPicker has={one?.tags} onPick={(tag) => pick(() => void addTag(ids, tag))()} />;

  if (trash || (notes.length === ids.length && notes.every((n) => n.trashedAt !== null)))
    return (
      <Menu
        label="This note"
        className="menu-small"
        sections={[
          {
            rows: [
              {
                icon: 'back',
                label: 'Restore',
                onPick: pick(() => {
                  set({ chosen: [] });
                  void restoreNotes(ids);
                }),
              },
            ],
          },
        ]}
      />
    );
  const pinned = notes.length === ids.length && notes.every((n) => n.pinnedAt !== null);
  const rows: (MenuRow | false | undefined)[] = [
    onOpen && { icon: 'notes', label: 'Open', onPick: pick(onOpen) },
    { icon: 'pin', label: pinned ? 'Unpin' : 'Pin', onPick: pick(() => void pinNotes(ids, !pinned)) },
    { icon: 'notebook', label: 'Move to', sub: true, onPick: () => setPage('move') },
    { icon: 'tag', label: 'Add tag', sub: true, onPick: () => setPage('tag') },
    ids.length === 1 && { icon: 'copy', label: 'Duplicate', onPick: pick(() => void duplicateNote(ids[0] as string)) },
  ];
  return (
    <Menu
      label={ids.length === 1 ? 'This note' : 'These notes'}
      className="menu-small"
      sections={[
        { rows: rows.filter((r): r is MenuRow => Boolean(r)) },
        {
          rows: [
            {
              icon: 'trash',
              label: 'Move to trash',
              danger: true,
              onPick: pick(() => {
                set({ chosen: [] });
                void trashNotes(ids);
              }),
            },
          ],
        },
      ]}
    />
  );
}
