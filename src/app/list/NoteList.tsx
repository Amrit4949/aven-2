/* The middle column: the notes of the place one is in. */

import type { NoteHead } from '../../main/library/library';
import type { Sort } from '../../main/library/search';
import { useState } from 'react';
import { inTrash, useApp } from '../state/app';
import { restore } from '../state/trash';
import { fileUrl } from '../note/pictures';
import { IconButton } from '../ui/controls';
import { Menu } from '../ui/Menu';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';
import { useNow } from '../ui/useNow';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'updated', label: 'Last changed' },
  { id: 'created', label: 'Date made' },
  { id: 'title', label: 'Title' },
];
const MINUTE = 60_000;

/** "Just now", "12 min ago", "9:40 am", "Yesterday", "14 Dec", "14 Dec 2025". */
export function when(at: number, now: number): string {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (now - at < MINUTE) return 'Just now';
  if (now - at < 60 * MINUTE) return `${Math.floor((now - at) / MINUTE)} min ago`;
  if (days === 0) return new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  return new Date(at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
  });
}

export function NoteList() {
  const { spot, list, sort, notebooks, openNote, newNote, setSort, go } = useApp();
  const menu = useMenu();
  const [row, setRow] = useState<{ at: Element; id: string } | null>(null);
  const now = useNow();
  if (spot.place.view !== 'notes') return null;
  const { place } = spot;
  const trash = inTrash(place);
  const named = place.where.notebookId ? null : new Map(notebooks.map((b) => [b.id, b.name]));
  return (
    <section className="note-list" aria-label={place.name}>
      <header className="list-head">
        <h1>{place.name}</h1>
        <span className="list-count tnum">{list.total}</span>
        <span className="grow" />
        <IconButton icon="sort" label="Sort" small onClick={menu.toggle} />
        {!trash && <IconButton icon="plus" label="New note here" small onClick={newNote} />}
      </header>
      {menu.anchor && (
        <Popover at={menu.anchor} onClose={menu.close} placement="bottom-end">
          <Menu
            label="Sort by"
            className="menu-small"
            sections={[
              {
                title: 'Sort by',
                rows: SORTS.map((s) => ({
                  label: s.label,
                  on: s.id === sort,
                  onPick: () => {
                    setSort(s.id);
                    menu.close();
                  },
                })),
              },
            ]}
          />
        </Popover>
      )}
      <div className="list-rows" role="listbox" aria-label="Notes">
        {list.notes.map((n) => (
          <ListRow
            key={n.id}
            note={n}
            now={now}
            on={n.id === spot.noteId}
            notebook={named?.get(n.notebookId)}
            onOpen={() => (trash ? go(place, n.id) : openNote(n.id))}
            onMenu={trash ? (at) => setRow({ at, id: n.id }) : undefined}
          />
        ))}
        {!list.notes.length && <p className="list-empty">{trash ? 'Nothing in the trash.' : 'No notes here yet.'}</p>}
      </div>
      {row && (
        <Popover at={row.at} onClose={() => setRow(null)} placement="bottom-end">
          <Menu
            label="This note"
            className="menu-small"
            sections={[
              {
                rows: [
                  {
                    icon: 'back',
                    label: 'Restore',
                    onPick: () => {
                      setRow(null);
                      void restore([row.id]);
                    },
                  },
                ],
              },
            ]}
          />
        </Popover>
      )}
    </section>
  );
}

function ListRow({
  note,
  on,
  now,
  notebook,
  onOpen,
  onMenu,
}: {
  note: NoteHead;
  on: boolean;
  now: number;
  notebook: string | undefined;
  onOpen: () => void;
  onMenu: ((at: Element) => void) | undefined;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      className="list-row"
      onClick={onOpen}
      // The right button, and the menu key or Shift+F10 on a row that has the focus.
      onContextMenu={
        onMenu &&
        ((e) => {
          e.preventDefault();
          onMenu(e.currentTarget);
        })
      }
    >
      <span className="list-meta">
        {note.pinnedAt && <Icon name="pin" size={14} />}
        {notebook && (
          <>
            <span className="list-book">{notebook}</span> ·{' '}
          </>
        )}
        {when(note.updatedAt, now)}
      </span>
      <span className="list-title">{note.title || note.firstLine || 'Untitled'}</span>
      <span className="list-text">{note.snippet}</span>
      {note.cover && <img className="list-cover" src={fileUrl(note.cover)} alt="" loading="lazy" />}
    </button>
  );
}
