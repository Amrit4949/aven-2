/* What the pointer and the keys do in the list: open, choose several, move to the trash, drag. */

import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { NoteHead } from '../../main/library/library';
import { trashNotes } from '../state/actions';
import { hasWords, inTrash, listWhere, placeKey, useApp } from '../state/app';
import { library } from '../state/library';
import { dragged } from '../ui/drag';
import { menuAt, type Anchor } from '../ui/layers';
import type { RowActions } from './ListRow';

/** Holding an arrow must not open every note it passes. */
const SETTLE = 150;

export interface RowMenu {
  at: Anchor;
  ids: string[];
}

const app = () => useApp.getState();
const row = (id: string) => document.querySelector<HTMLElement>(`.list-row[data-note="${CSS.escape(id)}"]`);
const focusRow = (id: string) => {
  const el = row(id);
  el?.focus();
  el?.scrollIntoView({ block: 'nearest' });
};

function open(note: NoteHead): void {
  const { spot, go, openNote } = app();
  const query = spot.place.view === 'notes' ? spot.place.where.query : undefined;
  if (inTrash(spot.place)) go(spot.place, note.id);
  // From a search, the words looked for are lit in the note that opens.
  else openNote(note.id, query && hasWords(query) ? { find: query } : undefined);
}

export function useRows() {
  const [menu, setMenu] = useState<RowMenu | null>(null);
  /** Where a choice that goes on with Shift began. */
  const from = useRef<string | null>(null);
  const soon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const handlers = useMemo(() => {
    /** Every row between where the choice began and this one. */
    const range = (to: string) => {
      const ids = app().list.notes.map((n) => n.id);
      const start = from.current && ids.includes(from.current) ? from.current : (app().spot.noteId ?? ids[0] ?? to);
      const a = Math.max(0, ids.indexOf(start));
      const b = ids.indexOf(to);
      from.current = start;
      app().set({ chosen: ids.slice(Math.min(a, b), Math.max(a, b) + 1) });
    };
    const actions: RowActions = {
      click: (e: MouseEvent, note) => {
        clearTimeout(soon.current);
        const { chosen, spot, list, set } = app();
        if (e.ctrlKey || e.metaKey) {
          // The open note is taken to be chosen already, as the first of them.
          const first = list.notes.some((n) => n.id === spot.noteId) && spot.noteId !== note.id ? [spot.noteId!] : [];
          const now = chosen.length ? chosen : first;
          from.current = note.id;
          set({ chosen: now.includes(note.id) ? now.filter((id) => id !== note.id) : [...now, note.id] });
        } else if (e.shiftKey) range(note.id);
        else {
          from.current = note.id;
          if (chosen.length) set({ chosen: [] });
          open(note);
        }
      },
      menu: (e, note) => {
        const { chosen } = app();
        setMenu({ at: menuAt(e), ids: chosen.includes(note.id) ? chosen : [note.id] });
      },
      drag: (e, note) => {
        const { chosen, list } = app();
        const ids = chosen.includes(note.id) ? chosen : [note.id];
        const these = new Set(ids);
        const loaded = list.notes.filter((n) => these.has(n.id));
        // Of rows that are not loaded nothing is known, so no notebook may claim to hold them all already.
        const books = [...new Set(loaded.map((n) => n.notebookId)), ...(loaded.length < ids.length ? [''] : [])];
        dragged('aven/notes', { ids, books }, ids.length).onDragStart(e);
      },
    };

    /** Goes to a row with the arrows: with Shift the choice grows, without it the note opens. */
    const goTo = (note: NoteHead, shift: boolean) => {
      clearTimeout(soon.current);
      focusRow(note.id);
      if (shift) return range(note.id);
      from.current = note.id;
      if (app().chosen.length) app().set({ chosen: [] });
      // In a small window an open note hides the list, so there only Enter opens.
      const here = placeKey(app().spot.place);
      // Not if one went somewhere else in the meantime.
      const settled = () => placeKey(app().spot.place) === here && open(note);
      if (window.innerWidth >= 900) soon.current = setTimeout(settled, SETTLE);
    };

    const last = async (shift: boolean) => {
      const { list } = app();
      // The last of all of them, not only of those that are loaded.
      if (list.notes.length < list.total) {
        useApp.setState({ limit: list.total });
        await app().refresh();
      }
      requestAnimationFrame(() => {
        const note = app().list.notes.at(-1);
        if (note) goTo(note, shift);
      });
    };

    const remove = async (at: number) => {
      const { chosen, list, spot, set } = app();
      if (inTrash(spot.place)) return;
      const ids = chosen.length ? chosen : [list.notes[at]!.id];
      const gone = new Set(ids);
      const next =
        list.notes.slice(at + 1).find((n) => !gone.has(n.id)) ??
        list.notes.slice(0, at).findLast((n) => !gone.has(n.id));
      clearTimeout(soon.current);
      set({ chosen: [] });
      await trashNotes(ids);
      if (next) requestAnimationFrame(() => focusRow(next.id));
    };

    const keys = (e: KeyboardEvent<HTMLElement>) => {
      if (e.nativeEvent.isComposing || e.altKey) return;
      const { list, sort, spot, filter, set, loadMore } = app();
      const at = list.notes.findIndex((n) => n.id === (e.target as HTMLElement).dataset.note);
      if (at < 0) return;
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      // Not with Shift: that is "Show or hide all answers" of the open note.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (spot.place.view !== 'notes') return;
        // All of this list, also the rows that are not loaded yet.
        const here = placeKey(spot.place);
        void library.listIds(listWhere(spot.place.where, filter), sort).then((ids) => {
          // Not if one went somewhere else before the answer came: these notes are not in sight there.
          if (placeKey(app().spot.place) === here && app().filter === filter) app().set({ chosen: ids });
        });
      } else if (step) {
        e.preventDefault();
        if (at + step >= list.notes.length - 1) void loadMore();
        const note = list.notes[Math.min(list.notes.length - 1, Math.max(0, at + step))]!;
        goTo(note, e.shiftKey);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goTo(list.notes[0]!, e.shiftKey);
      } else if (e.key === 'End') {
        e.preventDefault();
        void last(e.shiftKey);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(soon.current);
        const note = list.notes[at]!;
        if (app().chosen.length) set({ chosen: [] });
        open(note);
        if (note.trashedAt === null) set({ enter: note.id });
      } else if (e.key === 'Delete') {
        e.preventDefault();
        // Once for each press: a key held down must not go through the list note by note.
        if (!e.repeat) void remove(at);
      }
    };

    return { actions, keys };
  }, []);

  return { ...handlers, menu, closeMenu: () => setMenu(null) };
}
