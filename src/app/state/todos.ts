/* The to-dos of all notes, as the Tasks page shows them. One that is ticked stays where it is, struck through,
   until the page is opened again. */

import { create } from 'zustand';
import type { NoteTodos } from '../../main/library/library';
import { inSight, letGo, open, opened, tickHeld } from '../note/held';
import { remember } from './actions';
import { useApp } from './app';
import { library } from './library';
import { flushAll, written } from './savers';

export interface TodoNote {
  noteId: string;
  title: string;
  items: (NoteTodos['items'][number] & { done: boolean })[];
}
/** `more`: so many notes with open to-dos are not listed, because the page reads those changed last. */
export const useTodos = create<{ notes: TodoNote[] | null; more: number }>(() => ({ notes: null, more: 0 }));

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
  const [now, more] = await Promise.all([library.noteTodos(), library.moreTodoNotes()]);
  if (mine !== asked) return;
  const was = useTodos.getState().notes;
  useTodos.setState({ notes: merged(opened ? [] : (was ?? []), now), more });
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
  const again = () => write(noteId, place, text, !done);
  const not = (why: string) => {
    useApp.getState().set({ news: `Not ticked: ${why}` });
    return null;
  };
  if (!(await opened(noteId))) return not('that note is still being opened. Try again once it is.');
  const held = await tickHeld(noteId, place, text, done);
  if (held === 'again') return write(noteId, place, text, done);
  if (held) return held.ok ? () => held.undo() || again() : gone();
  if (!(await written(noteId))) return not('words of that note are not saved yet. Try again once they are.');
  // One has gone to it this moment: then the tick is for the editor after all.
  const seen = inSight(noteId);
  if (seen && open.inView !== noteId) return write(noteId, place, text, done);
  // The editor's words of it are old from here on. Out of sight it lets go of them. Under the eyes this is only a
  // note that may not be written in, or that was changed past the window: it is read anew.
  if (open.id === noteId && !seen) letGo();
  const ticking = library.tickTodo(noteId, place, text, done);
  open.ticking = ticking.catch(() => undefined);
  const found = await ticking;
  if (seen) useApp.getState().reopen();
  return found ? again : gone();
}

function gone(): null {
  useApp.getState().set({ toast: { text: 'That to-do is not in the note any more' } });
  void readTodos(false);
  return null;
}

let queue: Promise<unknown> = Promise.resolve();
/** One after another: a second tick, or taking one back, must find the first one written. */
function inTurn(work: () => Promise<void>): Promise<void> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  // A promise of its own: the queue has dealt with `next`, and a failure nobody waits for would never be said.
  return next.then(() => undefined);
}
export function tickTodo(noteId: string, place: number, text: string, done: boolean): Promise<void> {
  return inTurn(async () => {
    mark(noteId, place, text, done);
    const undo = await write(noteId, place, text, done).catch((e: unknown) => {
      mark(noteId, place, text, !done);
      throw e;
    });
    if (!undo) return mark(noteId, place, text, !done);
    remember(`A to-do ${done ? 'ticked' : 'not ticked'}`, () =>
      inTurn(async () => {
        if (await undo()) mark(noteId, place, text, !done);
      }),
    );
    await useApp.getState().refresh();
  });
}
