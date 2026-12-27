/* The middle column: the notes of the place one is in. It shows 200 of them and loads 200 more as its end
   comes near, so that every note of a long list can be reached. */

import { memo, useRef, useState } from 'react';
import type { Sort } from '../../main/library/search';
import { hasWords, inTrash, isSearch, placeKey, placeName, useApp } from '../state/app';
import { useFilesIn } from '../files-in/run';
import { UnknownWords } from '../search/found';
import { IconButton } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';
import { Menu } from '../ui/Menu';
import { useNow } from '../ui/useNow';
import { useWindowSize } from '../ui/useWindowSize';
import { ListRow } from './ListRow';
import { NoteMenu } from './NoteMenu';
import { Resizer } from './Resizer';
import { SeveralBar } from './SeveralBar';
import { useRows } from './useRows';
import { when } from './when';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'updated', label: 'Last changed' },
  { id: 'created', label: 'Date made' },
  { id: 'title', label: 'Title' },
];
/** This near the end of what is loaded, in px, the next rows are fetched. */
const NEAR = 2000;

/* It reads what it shows from the store itself, so nothing above it needs to draw it again: a long list
   must not be gone through each time a letter is saved. */
export const NoteList = memo(function NoteList() {
  const place = useApp((s) => s.spot.place);
  const noteId = useApp((s) => s.spot.noteId);
  const list = useApp((s) => s.list);
  const listOf = useApp((s) => s.listOf);
  const sort = useApp((s) => s.sort);
  const notebooks = useApp((s) => s.notebooks);
  const spaces = useApp((s) => s.spaces);
  const chosen = useApp((s) => s.chosen);
  const filter = useApp((s) => s.filter);
  const { newNote, setSort, setFilter, loadMore, openNote } = useApp.getState();
  const sorting = useMenu();
  const filterButton = useRef<HTMLDivElement>(null);
  const rows = useRows();
  const size = useWindowSize();
  const now = useNow();
  const [over, setOver] = useState(false);
  if (place.view !== 'notes') return null;
  const trash = inTrash(place);
  const search = isSearch(place);
  const ranked = search && hasWords(place.where.query!);
  const shown = listOf === placeKey(place);
  const name = placeName(place, notebooks, spaces);
  const named = place.where.notebookId ? null : new Map(notebooks.map((b) => [b.id, b.name]));
  const marked = new Set(chosen);
  const tabStop = list.notes.some((n) => n.id === noteId) ? noteId : list.notes[0]?.id;
  const { menu } = rows;
  const picked = list.notes.filter((n) => marked.has(n.id));
  const inMenu = new Set(menu?.ids);
  const closeFilter = () => {
    setFilter(null);
    filterButton.current?.querySelector('button')?.focus();
  };
  return (
    <section
      className={over ? 'note-list is-over' : 'note-list'}
      aria-label={name}
      // Files of the computer dropped onto the list come in as notes of their own.
      onDragOver={(e) => {
        if (trash || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (trash || !e.dataTransfer.files.length) return;
        e.preventDefault();
        void useFilesIn.getState().drop([...e.dataTransfer.files]);
      }}
    >
      {chosen.length ? (
        <SeveralBar ids={chosen} notes={picked} trash={trash} />
      ) : (
        <header className="list-head">
          <h1 className="cut" data-cut={name}>
            {name}
          </h1>
          <span className="list-count tnum">{shown && list.total.toLocaleString('en-IN')}</span>
          <span className="grow" />
          <div ref={filterButton}>
            <IconButton
              icon="filter"
              label="Filter"
              small
              on={filter !== null}
              onClick={() => (filter === null ? setFilter('') : closeFilter())}
            />
          </div>
          <IconButton
            icon="sort"
            label="Sort"
            small
            onClick={sorting.toggle}
            disabled={ranked}
            data-tip={ranked ? 'Found notes stand best match first' : 'Sort'}
          />
          {!trash && !search && <IconButton icon="plus" label="New note here" small onClick={newNote} />}
        </header>
      )}
      {filter !== null && (
        <div className="field list-filter">
          <Icon name="search" size={16} />
          <input
            ref={(el) => {
              // Once, as it opens; not each time the list is drawn again.
              if (el && !el.dataset.opened) {
                el.dataset.opened = 'yes';
                el.focus();
              }
            }}
            value={filter}
            placeholder="Words, #tag, in:notebook"
            aria-label="Filter this list"
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.key !== 'Escape') return;
              e.preventDefault();
              if (filter) setFilter('');
              else closeFilter();
            }}
          />
        </div>
      )}
      {shown && <UnknownWords unknown={list.unknown} leftOut={list.leftOut} total={list.total} />}
      {sorting.anchor && (
        <Popover at={sorting.anchor} onClose={sorting.close} placement="bottom-end">
          <Menu
            label="Sort by"
            className="menu-small"
            sections={[
              {
                title: 'Sort by',
                rows: SORTS.map((s) => ({
                  label: trash && s.id === 'updated' ? 'Moved to trash' : s.label,
                  on: s.id === sort,
                  onPick: () => {
                    setSort(s.id);
                    sorting.close();
                  },
                })),
              },
            ]}
          />
        </Popover>
      )}
      <div
        // Another place starts from its top; the same place keeps where it was scrolled to.
        key={placeKey(place)}
        className="list-rows"
        role="listbox"
        aria-label="Notes"
        aria-multiselectable="true"
        onKeyDown={rows.keys}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < NEAR) void loadMore();
        }}
      >
        {list.notes.map((n) => (
          <ListRow
            key={n.id}
            note={n}
            open={n.id === noteId}
            chosen={marked.has(n.id)}
            choosing={chosen.length > 0}
            tabStop={n.id === tabStop}
            time={when(trash && sort === 'updated' ? (n.trashedAt ?? n.updatedAt) : n.updatedAt, now)}
            notebook={named?.get(n.notebookId)}
            draggable={!trash}
            actions={rows.actions}
          />
        ))}
        {!list.notes.length && shown && (
          <p className="list-empty">
            {filter?.trim()
              ? 'Nothing here has these words.'
              : search
                ? 'No note has what this search looks for.'
                : trash
                  ? 'Nothing in the trash.'
                  : 'No notes here yet.'}
          </p>
        )}
      </div>
      {size === 'large' && <Resizer />}
      {menu && (
        <Popover at={menu.at} onClose={rows.closeMenu}>
          <NoteMenu
            ids={menu.ids}
            notes={list.notes.filter((n) => inMenu.has(n.id))}
            trash={trash}
            onOpen={menu.ids.length === 1 && !trash ? () => openNote(menu.ids[0]!) : undefined}
            close={rows.closeMenu}
          />
        </Popover>
      )}
    </section>
  );
});
