/* The to-dos of all notes, as the Tasks page shows them. One that is ticked stays where it is, struck through,
   until the page is opened again. */

import { create } from 'zustand';
import type { NoteTodos } from '../../main/library/library';
import { letGo, open, tickHeld } from '../note/held';
import { remember } from './actions';
import { useApp } from './app';
import { library } from './library';
import { flushAll, written } from './savers';

export interface TodoNote {
  noteId: string;
  title: string;
  items: (NoteTodos['items'][number] & { done: boolean })[];
}
export const useTodos = create<{ notes: TodoNote[] | null }>(() => ({ notes: null }));

const same = (a: TodoNote['items'][number], b: TodoNote['items'][number]) => a.place === b.place && a.text === b.text;

/** What was read now, with those ticked here since the page was opened still standing where they stood. */
function merged(was: TodoNote[], now: NoteTodos[]): TodoNote[] {
  const fresh = new Map(now.map((n) => [n.noteId, n]));
  const out = was.flatMap((note): TodoNote[] => {
    const next = fresh.get(note.noteId);
    fresh.delete(note.noteId);
    const open = (next?.items ?? []).map((i) => ({ ...i, done: false }));
    const struck = note.items.filter((i) => i.done && !open.some((o) => same(o, i)));
    const items = [...open, ...struck].sort((a, b) => a.place - b.place);
    return items.length ? [{ noteId: note.noteId, title: next?.title ?? note.title, items }] : [];
  });
  return [...out, ...[...fresh.values()].map((n) => ({ ...n, items: n.items.map((i) => ({ ...i, done: false })) }))];
}

let asked = 0;
/** Reads them again. `opened`: the page has just been opened, so what was ticked before is gone from it. */
export async function readTodos(opened: boolean): Promise<void> {
  const mine = (asked += 1);
  if (opened) {
    const left = (useTodos.getState().notes ?? []).flatMap((n) => {
      const items = n.items.filter((i) => !i.done);
      return items.length ? [{ ...n, items }] : [];
    });
    useTodos.setState({ notes: useTodos.getState().notes && left });
  }
  // What was typed a moment ago is read too.
  await flushAll();
  const now = await library.noteTodos();
  if (mine !== asked) return;
  const was = useTodos.getState().notes;
  useTodos.setState({ notes: merged(opened ? [] : (was ?? []), now) });
}

function mark(noteId: string, place: number, text: string, done: boolean): void {
  const notes = useTodos.getState().notes ?? [];
  useTodos.setState({
    notes: notes.map((n) =>
      n.noteId === noteId
        ? { ...n, items: n.items.map((i) => (same(i, { place, text, done }) ? { ...i, done } : i)) }
        : n,
    ),
  });
}

/** Writes one tick: in the editor where it holds the note's newest words, else in the library. Answers how to
    take it back, or null where nothing was written. */
async function write(noteId: string, place: number, text: string, done: boolean): Promise<(() => unknown) | null> {
  const again = async () => {
    await write(noteId, place, text, !done);
  };
  const held = await tickHeld(noteId, place, text, done);
  if (held) return held.ok ? () => held.undo() || again() : gone();
  if (!(await written(noteId))) {
    useApp.getState().set({ news: 'Not ticked: words of that note are not saved yet. Try again once they are.' });
    return null;
  }
  // The editor's words of it are old from here on. Out of sight it lets go of them; a note that was opened in
  // this very moment is read anew, never blanked under the eyes.
  const inSight = () => useApp.getState().spot.noteId === noteId;
  if (open.id === noteId && !inSight()) letGo();
  if (!(await library.tickTodo(noteId, place, text, done))) return gone();
  if (inSight()) useApp.getState().reopen();
  return again;
}

function gone(): null {
  useApp.getState().set({ toast: { text: 'That to-do is not in the note any more' } });
  void readTodos(false);
  return null;
}

let queue: Promise<unknown> = Promise.resolve();
/** One after another: a second tick must find the first one written. */
export function tickTodo(noteId: string, place: number, text: string, done: boolean): Promise<void> {
  const next = queue.then(async () => {
    mark(noteId, place, text, done);
    const undo = await write(noteId, place, text, done).catch((e: unknown) => {
      mark(noteId, place, text, !done);
      throw e;
    });
    if (!undo) return mark(noteId, place, text, !done);
    remember(`A to-do ${done ? 'ticked' : 'not ticked'}`, async () => {
      await undo();
      mark(noteId, place, text, !done);
    });
    await useApp.getState().refresh();
  });
  queue = next.catch(() => undefined);
  return next;
}
