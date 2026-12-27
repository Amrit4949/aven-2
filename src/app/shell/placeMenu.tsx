/* What can be done with a row of the sidebar, a title of a section, or the sidebar itself. The same menu
   opens with the right button, with the menu key and with ⋯. */

import { useState } from 'react';
import type { SavedSearch } from '../../main/library/library';
import type { Notebook, Space } from '../../main/library/places';
import {
  arrangeNotebooks,
  arrangeSearches,
  arrangeSpaces,
  deleteNotebook,
  deleteSearch,
  deleteSpace,
  deleteTag,
  lastStep,
  many,
  moveNotebook,
  newNotebook,
  newSpace,
  setSections,
  takeBack,
} from '../state/actions';
import { inNotebook, useApp } from '../state/app';
import { Menu, type MenuRow, type MenuSection } from '../ui/Menu';
import { printNotebook } from '../print/open';
import { useExport } from '../export/run';
import { movedSection, readSections, SECTIONS, type SectionId } from './sections';

export type Target =
  | { kind: 'notes' }
  | { kind: 'notebook'; book: Notebook }
  | { kind: 'space'; space: Space }
  | { kind: 'tag'; path: string; count: number }
  | { kind: 'search'; search: SavedSearch }
  | { kind: 'section'; id: SectionId }
  | { kind: 'sidebar' };

/** The list with one entry a step earlier or later. */
function stepped<T>(list: T[], item: T, by: 1 | -1): T[] {
  const next = list.filter((x) => x !== item);
  next.splice(list.indexOf(item) + by, 0, item);
  return next;
}

/** A notebook moved one step among those it stands with. The order is that of all notebooks together. */
function stepNotebook(all: Notebook[], book: Notebook, by: 1 | -1): void {
  const ids = all.map((b) => b.id);
  const beside = all.filter((b) => b.spaceId === book.spaceId && b.id !== 'inbox');
  const other = beside[beside.findIndex((b) => b.id === book.id) + by];
  if (!other) return;
  const next = ids.filter((id) => id !== book.id);
  next.splice(next.indexOf(other.id) + (by > 0 ? 1 : 0), 0, book.id);
  void arrangeNotebooks(next, book, book.spaceId);
}

function steps<T>(list: T[], item: T, move: (by: 1 | -1) => void): MenuRow[] {
  const at = list.indexOf(item);
  const rows: MenuRow[] = [];
  if (at > 0) rows.push({ icon: 'up', label: 'Move up', onPick: () => move(-1) });
  if (at >= 0 && at < list.length - 1) rows.push({ icon: 'down', label: 'Move down', onPick: () => move(1) });
  return rows;
}

export function PlaceMenu({ target, close }: { target: Target; close: () => void }) {
  const { spaces, notebooks, searches, settings, go, newNote, set } = useApp();
  const [toSpace, setToSpace] = useState(false);
  const pick =
    (run: () => void): (() => void) =>
    () => {
      close();
      run();
    };
  const picked = (rows: MenuRow[]) => rows.map((r) => ({ ...r, onPick: r.onPick && pick(r.onPick) }));
  const sections = readSections(settings.sections);

  /** Which sections are shown, at the foot of the menus of the sidebar itself. */
  const shown: MenuSection = {
    title: 'Show',
    rows: sections.order.map((id) => {
      const on = !sections.hidden.includes(id);
      return {
        id: `show-${id}`,
        label: SECTIONS[id],
        on,
        onPick: pick(() =>
          setSections(
            { ...sections, hidden: on ? [...sections.hidden, id] : sections.hidden.filter((x) => x !== id) },
            `${SECTIONS[id]} ${on ? 'hidden' : 'shown'}`,
          ),
        ),
      };
    }),
  };
  const making: MenuRow[] = [
    { icon: 'notebook', label: 'New notebook', onPick: pick(() => void newNotebook(null)) },
    { icon: 'space', label: 'New space', onPick: pick(() => void newSpace()) },
  ];

  if (target.kind === 'notes')
    return <Menu label="Notes" sections={[{ rows: picked([{ icon: 'plus', label: 'New note', onPick: newNote }]) }]} />;

  if (target.kind === 'sidebar') {
    const last = lastStep();
    const undo: MenuRow = { icon: 'undo', label: 'Undo', hint: last, onPick: pick(() => void takeBack()) };
    return <Menu label="Sidebar" sections={[...(last ? [{ rows: [undo] }] : []), { rows: making }, shown]} />;
  }

  if (target.kind === 'section') {
    const { id } = target;
    const visible = sections.order.filter((x) => !sections.hidden.includes(x));
    const move = (by: 1 | -1) => {
      const other = visible[visible.indexOf(id) + by] as SectionId;
      setSections(movedSection(sections, id, sections.order.indexOf(other)), `${SECTIONS[id]} moved`);
    };
    const hide = () => setSections({ ...sections, hidden: [...sections.hidden, id] }, `${SECTIONS[id]} hidden`);
    return (
      <Menu
        label={SECTIONS[id]}
        sections={[
          ...(id === 'notebooks' ? [{ rows: making }] : []),
          { rows: picked([...steps(visible, id, move), { icon: 'eye', label: 'Hide', onPick: hide }]) },
          shown,
        ]}
      />
    );
  }

  if (target.kind === 'tag') {
    const { path, count } = target;
    return (
      <Menu
        label={`#${path}`}
        sections={[
          { rows: picked([{ icon: 'pen', label: 'Rename', onPick: () => set({ editing: `tag:${path}` }) }]) },
          {
            rows: picked([
              {
                icon: 'trash',
                label: 'Delete tag',
                hint: count ? `Taken off ${many(count)}` : 'No note has it',
                danger: true,
                onPick: () => void deleteTag(path),
              },
            ]),
          },
        ]}
      />
    );
  }

  if (target.kind === 'search') {
    const { search } = target;
    const all = searches.map((s) => s.id);
    return (
      <Menu
        label={search.name}
        sections={[
          {
            rows: picked([
              { icon: 'pen', label: 'Rename', onPick: () => set({ editing: `search:${search.id}` }) },
              ...steps(all, search.id, (by) => void arrangeSearches(stepped(all, search.id, by), search)),
            ]),
          },
          {
            rows: picked([
              {
                icon: 'trash',
                label: 'Delete search',
                hint: 'Its notes stay',
                danger: true,
                onPick: () => void deleteSearch(search),
              },
            ]),
          },
        ]}
      />
    );
  }

  if (target.kind === 'space') {
    const { space } = target;
    const ids = spaces.map((s) => s.id);
    return (
      <Menu
        label={space.name}
        sections={[
          {
            rows: picked([
              { icon: 'notebook', label: 'New notebook here', onPick: () => void newNotebook(space.id) },
              { icon: 'pen', label: 'Rename', onPick: () => set({ editing: `space:${space.id}` }) },
              ...steps(ids, space.id, (by) => void arrangeSpaces(stepped(ids, space.id, by), space)),
            ]),
          },
          {
            rows: picked([
              {
                icon: 'trash',
                label: 'Delete space',
                hint: 'Its notebooks stay',
                danger: true,
                onPick: () => void deleteSpace(space),
              },
            ]),
          },
        ]}
      />
    );
  }

  const { book } = target;
  const here: MenuRow = {
    icon: 'plus',
    label: 'New note here',
    onPick: () => {
      go(inNotebook(book));
      newNote();
    },
  };
  const print: MenuRow = { icon: 'print', label: 'Print or save as PDF', onPick: () => void printNotebook(book.id) };
  const markdown: MenuRow = {
    icon: 'export',
    label: 'Export as Markdown',
    onPick: () => void useExport.getState().markdown({ notebook: book.id }),
  };
  if (book.id === 'inbox') return <Menu label={book.name} sections={[{ rows: picked([here, print, markdown]) }]} />;
  if (toSpace) {
    const move = (to: Parameters<typeof moveNotebook>[1]) => pick(() => void moveNotebook(book, to));
    return (
      <Menu
        // A menu of its own, not the first one with other rows: its field takes the keys as it opens.
        key="space"
        label="Move to a space"
        search="Find or name a space"
        create={(name) => ({ id: 'new', icon: 'plus', label: `New space “${name}”`, onPick: move({ name }) })}
        sections={[
          {
            title: 'Move to a space',
            rows: [
              {
                id: 'none',
                label: 'No space',
                on: book.spaceId === null ? true : undefined,
                onPick: move({ id: null }),
              },
              ...spaces.map((s) => ({
                id: s.id,
                icon: 'space' as const,
                label: s.name,
                on: s.id === book.spaceId ? true : undefined,
                onPick: move({ id: s.id }),
              })),
            ],
          },
        ]}
      />
    );
  }
  const beside = notebooks.filter((b) => b.spaceId === book.spaceId && b.id !== 'inbox').map((b) => b.id);
  return (
    <Menu
      label={book.name}
      sections={[
        {
          rows: [
            ...picked([here, { icon: 'pen', label: 'Rename', onPick: () => set({ editing: `notebook:${book.id}` }) }]),
            { icon: 'space', label: 'Move to a space', sub: true, onPick: () => setToSpace(true) },
            ...picked(steps(beside, book.id, (by) => stepNotebook(notebooks, book, by))),
            ...picked([print, markdown]),
          ],
        },
        {
          rows: picked([
            {
              icon: 'trash',
              label: 'Delete notebook',
              hint: book.count
                ? `Its ${book.count === 1 ? 'note goes' : `${many(book.count)} go`} to the Inbox`
                : 'It holds no notes',
              danger: true,
              onPick: () => void deleteNotebook(book),
            },
          ]),
        },
      ]}
    />
  );
}
