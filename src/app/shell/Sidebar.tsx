/* Where everything is: search, new note, home, then pinned notes, notebooks by space and tags. */

import { useState, type ReactNode } from 'react';
import type { Notebook, Tag } from '../../main/library/places';
import { dayOf } from '../../shared/text/days';
import { NoteMenu } from '../list/NoteMenu';
import { newNotebook, renameNotebook, renameSearch, renameSpace, renameTag } from '../state/actions';
import {
  ALL,
  CLIPS,
  HOME,
  inNotebook,
  inSpace,
  samePlace,
  searchPlace,
  useApp,
  withTag,
  type Place,
} from '../state/app';
import { Button, IconButton, Kbd } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { menuAt, Popover, type Anchor } from '../ui/layers';
import { useNow } from '../ui/useNow';
import { dragged } from '../ui/drag';
import { DriveLate } from './DriveLate';
import { PlaceMenu, type Target } from './placeMenu';
import { RenameRow, Row } from './SideRow';
import { readSections, SECTIONS, type SectionId } from './sections';
import { notebookDrag, sectionDrag, spaceDrop, tagDrop } from './sideDrag';

type Open = { at: Anchor; target: Target | { kind: 'note'; id: string } } | null;

function Section({
  id,
  children,
  onAdd,
  addLabel,
  onMenu,
}: {
  id: SectionId;
  children: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
  onMenu: (at: Anchor) => void;
}) {
  const folded = useApp((s) => s.look.folded);
  const setLook = useApp((s) => s.setLook);
  const open = !folded.includes(id);
  return (
    <section className="side-section">
      <div className="side-head" onContextMenu={(e) => onMenu(menuAt(e))} {...sectionDrag(id)}>
        <button
          type="button"
          className="side-title"
          aria-expanded={open}
          onClick={() => setLook({ folded: open ? [...folded, id] : folded.filter((x) => x !== id) })}
        >
          {SECTIONS[id]}
          <Icon name={open ? 'down' : 'right'} size={14} />
        </button>
        <IconButton icon="more" label={`Options for ${SECTIONS[id]}`} small onClick={(e) => onMenu(e.currentTarget)} />
        {onAdd && <IconButton icon="plus" label={addLabel ?? 'Add'} small onClick={onAdd} />}
      </div>
      {open && children}
    </section>
  );
}

/** "polity/constitution" stands inside "polity" when that tag exists too, and shows only its own part of the name. */
export function tagRows(tags: Tag[]): (Tag & { label: string; inner: boolean })[] {
  const all = new Set(tags.map((t) => t.path));
  return tags.map((t) => {
    const cut = t.path.lastIndexOf('/');
    const inner = cut > 0 && all.has(t.path.slice(0, cut));
    return { ...t, inner, label: inner ? t.path.slice(cut + 1) : t.path };
  });
}

export function Sidebar() {
  const app = useApp();
  const { spot, spaces, notebooks, tags, tasks, searches, pinned, clips, list, editing, settings, go, set } = app;
  const [menu, setMenu] = useState<Open>(null);
  const today = dayOf(useNow());
  /** What waits: late, and due today. */
  const waiting = tasks.filter((t) => !t.doneAt && t.dueOn !== null && t.dueOn <= today).length;
  const at = (p: Place) => samePlace(spot.place, p);
  const open = (target: NonNullable<Open>['target']) => (where: Anchor) => setMenu({ at: where, target });
  const close = () => setMenu(null);

  const books = (all: Notebook[], inner = false) =>
    all.map((b) =>
      editing === `notebook:${b.id}` ? (
        <RenameRow
          key={b.id}
          id={`notebook:${b.id}`}
          icon="notebook"
          name={b.name}
          label="Name of the notebook"
          inner={inner}
          onKeep={(typed) => void renameNotebook(b, typed)}
        />
      ) : (
        <Row
          key={b.id}
          id={`notebook:${b.id}`}
          icon={b.id === 'inbox' ? 'inbox' : 'notebook'}
          label={b.name}
          count={b.count}
          inner={inner}
          on={at(inNotebook(b))}
          onClick={() => go(inNotebook(b))}
          onMenu={open({ kind: 'notebook', book: b })}
          drag={notebookDrag(b)}
        />
      ),
    );

  const section: Record<SectionId, () => ReactNode> = {
    pinned: () =>
      pinned.length > 0 && (
        <Section key="pinned" id="pinned" onMenu={open({ kind: 'section', id: 'pinned' })}>
          {pinned.map((n) => (
            <Row
              key={n.id}
              icon="pin"
              label={n.title || n.firstLine || 'Untitled'}
              on={spot.noteId === n.id}
              onClick={() => app.openNote(n.id)}
              onMenu={open({ kind: 'note', id: n.id })}
              drag={dragged('aven/notes', { ids: [n.id], books: [n.notebookId] })}
            />
          ))}
        </Section>
      ),
    notebooks: () => (
      <Section
        key="notebooks"
        id="notebooks"
        onAdd={() => void newNotebook(null)}
        addLabel="New notebook"
        onMenu={open({ kind: 'section', id: 'notebooks' })}
      >
        {books(notebooks.filter((b) => !b.spaceId))}
        {spaces.map((s) => (
          <div key={s.id} className="side-space">
            {editing === `space:${s.id}` ? (
              <RenameRow
                id={`space:${s.id}`}
                icon="space"
                name={s.name}
                label="Name of the space"
                onKeep={(typed) => void renameSpace(s, typed)}
              />
            ) : (
              <Row
                id={`space:${s.id}`}
                icon="space"
                label={s.name}
                on={at(inSpace(s))}
                onClick={() => go(inSpace(s))}
                onMenu={open({ kind: 'space', space: s })}
                drag={spaceDrop(s)}
              />
            )}
            {books(
              notebooks.filter((b) => b.spaceId === s.id),
              true,
            )}
          </div>
        ))}
      </Section>
    ),
    tags: () =>
      tags.length > 0 && (
        <Section key="tags" id="tags" onMenu={open({ kind: 'section', id: 'tags' })}>
          {tagRows(tags).map((t) =>
            editing === `tag:${t.path}` ? (
              <RenameRow
                key={t.path}
                id={`tag:${t.path}`}
                icon="tag"
                name={t.path}
                label="Name of the tag"
                inner={t.inner}
                onKeep={(typed) => void renameTag(t.path, typed)}
              />
            ) : (
              <Row
                key={t.path}
                id={`tag:${t.path}`}
                icon="tag"
                label={t.label}
                count={t.count}
                inner={t.inner}
                on={at(withTag(t.path))}
                onClick={() => go(withTag(t.path))}
                onMenu={open({ kind: 'tag', path: t.path, count: t.count })}
                drag={tagDrop(t.path)}
              />
            ),
          )}
        </Section>
      ),
    searches: () =>
      searches.length > 0 && (
        <Section key="searches" id="searches" onMenu={open({ kind: 'section', id: 'searches' })}>
          {searches.map((s) =>
            editing === `search:${s.id}` ? (
              <RenameRow
                key={s.id}
                id={`search:${s.id}`}
                icon="search"
                name={s.name}
                label="Name of the search"
                onKeep={(typed) => void renameSearch(s, typed)}
              />
            ) : (
              <Row
                key={s.id}
                id={`search:${s.id}`}
                icon="search"
                label={s.name}
                on={at(searchPlace(s.query, s.name))}
                onClick={() => go(searchPlace(s.query, s.name))}
                onMenu={open({ kind: 'search', search: s })}
              />
            ),
          )}
        </Section>
      ),
  };

  const { order, hidden } = readSections(settings.sections);
  const total = notebooks.reduce((sum, b) => sum + b.count, 0) || list.total;
  const note = menu?.target.kind === 'note' ? pinned.find((n) => n.id === (menu.target as { id: string }).id) : null;
  return (
    <nav
      className="sidebar"
      aria-label="Library"
      // The sidebar's own menu, wherever no row or title has one.
      onContextMenu={(e) => {
        // An open menu is a child of this in React though not on the page, so a press in it arrives here too.
        if (!(e.target as Element).closest('input, .layer')) open({ kind: 'sidebar' })(menuAt(e));
      }}
    >
      <button type="button" className="field side-search" onClick={() => set({ dialog: 'search' })}>
        <Icon name="search" size={16} />
        <span>Search</span>
        <Kbd keys="Ctrl+K" />
      </button>
      <Button kind="primary" icon="plus" label="New note" wide onClick={app.newNote} />
      <div className="side-scroll">
        <div className="side-section">
          <Row icon="home" label="Home" on={at(HOME)} onClick={() => go(HOME)} />
          <Row
            icon="notes"
            label="Notes"
            count={total}
            on={at(ALL)}
            onClick={() => go(ALL)}
            onMenu={open({ kind: 'notes' })}
          />
          <Row
            icon="task"
            label="Tasks"
            count={waiting}
            on={at({ view: 'tasks' })}
            onClick={() => go({ view: 'tasks' })}
          />
          {clips > 0 && <Row icon="globe" label="Clips" count={clips} on={at(CLIPS)} onClick={() => go(CLIPS)} />}
        </div>
        {order.filter((id) => !hidden.includes(id)).map((id) => section[id]())}
      </div>
      <DriveLate />
      <div className="side-foot">
        <Row icon="settings" label="Settings" onClick={() => set({ dialog: 'settings' })} />
        <IconButton
          icon="more"
          label="Sidebar options"
          small
          onClick={(e) => open({ kind: 'sidebar' })(e.currentTarget)}
        />
      </div>
      {menu && (
        <Popover at={menu.at} onClose={close}>
          {menu.target.kind === 'note' ? (
            note && <NoteMenu ids={[note.id]} notes={[note]} onOpen={() => app.openNote(note.id)} close={close} />
          ) : (
            <PlaceMenu target={menu.target} close={close} />
          )}
        </Popover>
      )}
    </nav>
  );
}
