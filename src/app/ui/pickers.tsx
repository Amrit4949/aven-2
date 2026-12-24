/* Choosing where notes go, and which tag they get. Used by the strip over a note, the list and the bar for
   several notes. */

import type { Notebook } from '../../main/library/places';
import { useApp } from '../state/app';
import { Menu, type MenuRow, type MenuSection } from './Menu';

/** A notebook that is there, or the name of one to make. */
export type Destination = { id: string } | { name: string };

export function MovePicker({ current, onPick }: { current: string | null; onPick: (to: Destination) => void }) {
  const notebooks = useApp((s) => s.notebooks);
  const spaces = useApp((s) => s.spaces);
  const recent = useApp((s) => s.look.recentBooks);
  const row = (b: Notebook): MenuRow => ({
    id: b.id,
    icon: b.id === 'inbox' ? 'inbox' : 'notebook',
    label: b.name,
    on: b.id === current ? true : undefined,
    onPick: () => onPick({ id: b.id }),
  });
  const used = recent
    .filter((id) => id !== current)
    .flatMap((id) => notebooks.filter((b) => b.id === id))
    .slice(0, 3);
  const sections: MenuSection[] = [
    { title: 'Last used', shortcut: true, rows: used.map((b) => ({ ...row(b), id: `last-${b.id}` })) },
    { title: 'Move to', rows: notebooks.filter((b) => !b.spaceId).map(row) },
    ...spaces.map((s) => ({ title: s.name, rows: notebooks.filter((b) => b.spaceId === s.id).map(row) })),
  ].filter((s) => s.rows.length);
  return (
    <Menu
      label="Move to"
      search="Find a notebook"
      sections={sections}
      create={(name) => ({ id: 'new', icon: 'plus', label: `New notebook “${name}”`, onPick: () => onPick({ name }) })}
    />
  );
}

export function TagPicker({ has, onPick }: { has?: string[]; onPick: (tag: string) => void }) {
  const tags = useApp((s) => s.tags);
  return (
    <Menu
      label="Add tag"
      search="Find or name a tag"
      sections={[
        {
          title: 'Add tag',
          rows: tags
            .filter((t) => !has?.includes(t.path))
            .map((t) => ({ id: t.path, icon: 'tag' as const, label: t.path, onPick: () => onPick(t.path) })),
        },
      ]}
      create={(name) => ({ id: 'new', icon: 'plus', label: `New tag “${name}”`, onPick: () => onPick(name) })}
    />
  );
}
