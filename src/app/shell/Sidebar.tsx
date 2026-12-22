/* Where everything is: search, new note, home, pinned notes, notebooks by space, tags. */

import { useState, type ReactNode } from 'react';
import type { Notebook, Tag } from '../../main/library/places';
import { ALL, HOME, inNotebook, samePlace, useApp, withTag, type Place } from '../state/app';
import { library } from '../state/library';
import { Button, IconButton, Kbd } from '../ui/controls';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';

function Row({
  icon,
  label,
  count,
  on,
  onClick,
  inner,
}: {
  icon: IconName;
  label: string;
  count?: number;
  on?: boolean;
  onClick: () => void;
  inner?: boolean;
}) {
  return (
    <button
      type="button"
      className={`side-row${on ? ' is-on' : ''}${inner ? ' is-inner' : ''}`}
      aria-current={on ? 'page' : undefined}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
      <span className="side-label">{label}</span>
      {count ? <span className="side-count tnum">{count}</span> : null}
    </button>
  );
}

function Section({
  title,
  children,
  onAdd,
  addLabel,
}: {
  title: string;
  children: ReactNode;
  onAdd?: () => void;
  addLabel?: string;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section className="side-section">
      <div className="side-head">
        <button type="button" className="side-title" aria-expanded={open} onClick={() => setOpen(!open)}>
          {title}
          <Icon name={open ? 'down' : 'right'} size={14} />
        </button>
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
  const { spot, spaces, notebooks, tags, tasks, pinned, list, go, openNote, newNote, set, refresh } = useApp();
  const at = (p: Place) => samePlace(spot.place, p);
  const books = (all: Notebook[], inner = false) =>
    all.map((b) => (
      <Row
        key={b.id}
        icon={b.id === 'inbox' ? 'inbox' : 'notebook'}
        label={b.name}
        count={b.count}
        inner={inner}
        on={at(inNotebook(b))}
        onClick={() => go(inNotebook(b))}
      />
    ));
  const total = notebooks.reduce((sum, b) => sum + b.count, 0) || list.total;
  const add = (what: 'notebook' | 'space') =>
    void (
      what === 'space' ? library.saveSpace({ name: 'New space' }) : library.saveNotebook({ name: 'New notebook' })
    ).then(refresh);
  return (
    <nav className="sidebar" aria-label="Library">
      <button type="button" className="field side-search" onClick={() => set({ dialog: 'search' })}>
        <Icon name="search" size={16} />
        <span>Search</span>
        <Kbd keys="Ctrl+K" />
      </button>
      <Button kind="primary" icon="plus" label="New note" wide onClick={newNote} />
      <div className="side-scroll">
        <div className="side-section">
          <Row icon="home" label="Home" on={at(HOME)} onClick={() => go(HOME)} />
          <Row icon="notes" label="Notes" count={total} on={at(ALL)} onClick={() => go(ALL)} />
          <Row
            icon="task"
            label="Tasks"
            count={tasks.filter((t) => !t.doneAt).length}
            on={at({ view: 'tasks' })}
            onClick={() => go({ view: 'tasks' })}
          />
        </div>
        {pinned.length > 0 && (
          <Section title="Pinned">
            {pinned.map((n) => (
              <Row
                key={n.id}
                icon="pin"
                label={n.title || n.firstLine || 'Untitled'}
                on={spot.noteId === n.id}
                onClick={() => openNote(n.id)}
              />
            ))}
          </Section>
        )}
        <Section title="Notebooks" onAdd={() => add('notebook')} addLabel="New notebook">
          {books(notebooks.filter((b) => !b.spaceId))}
          {spaces.map((s) => (
            <div key={s.id} className="side-space">
              <div className="side-space-name">
                <Icon name="space" size={16} />
                {s.name}
              </div>
              {books(
                notebooks.filter((b) => b.spaceId === s.id),
                true,
              )}
            </div>
          ))}
        </Section>
        {tags.length > 0 && (
          <Section title="Tags">
            {tagRows(tags).map((t) => (
              <Row
                key={t.path}
                icon="tag"
                label={t.label}
                count={t.count}
                inner={t.inner}
                on={at(withTag(t.path))}
                onClick={() => go(withTag(t.path))}
              />
            ))}
          </Section>
        )}
      </div>
      <div className="side-foot">
        <Row icon="settings" label="Settings" onClick={() => set({ dialog: 'settings' })} />
      </div>
    </nav>
  );
}
