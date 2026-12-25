/* Everything that is done to notes, notebooks, spaces and tags from a menu, a key or by dragging. Each says
   what happened in the toast and can be taken back there, and also when the toast is gone: with Ctrl+Z in the
   list or the sidebar, or from the sidebar's own menu. None of it changes the words of a note or its time. */

import type { SavedSearch, TagChange } from '../../main/library/library';
import type { Notebook, Space } from '../../main/library/places';
import { tagName } from '../../shared/text/tagName';
import { readSections, type SectionId } from '../shell/sections';
import type { Destination } from '../ui/pickers';
import { ALL, inNotebook, inSpace, samePlace, searchPlace, useApp, withTag, type Place } from './app';
import { library } from './library';
import { flushAll } from './savers';

const app = () => useApp.getState();
export const many = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'note' : 'notes'}`;
/** "Moved to Ethics" for one note, "3 notes moved to Ethics" for more. */
const said = (n: number, what: string) =>
  n === 1 ? `${what[0]!.toUpperCase()}${what.slice(1)}` : `${many(n)} ${what}`;

async function show(): Promise<void> {
  app().touch(); // the open note may be one of those that changed
  await app().refresh();
}

interface Step {
  text: string;
  undo: () => unknown;
}
/** What was done and can be taken back, the newest last. Always the newest goes first, so each finds things as
    it left them. Kept until Aven closes. */
const steps: Step[] = [];
const MOST = 100;
/** What an Undo would take back now. */
export const lastStep = (): string | undefined => steps.at(-1)?.text;

async function take(step: Step): Promise<void> {
  const at = steps.indexOf(step);
  if (at < 0) return; // taken back already
  steps.splice(at, 1);
  try {
    await step.undo();
  } catch (e) {
    steps.splice(at, 0, step); // it could not be written: it can be tried again
    throw e;
  }
  await show();
}
/** Undo when the toast is gone. */
export async function takeBack(): Promise<void> {
  const step = steps.at(-1);
  if (step) await take(step);
  app().set({ toast: { text: step ? `Taken back: ${step.text}` : 'Nothing to take back' } });
}

/** A step that is plain to see on the page, so it says nothing of itself: Ctrl+Z takes it back. */
export function remember(text: string, undo: Step['undo']): Step {
  const step = { text, undo };
  steps.push(step);
  if (steps.length > MOST) steps.shift();
  return step;
}

function offer(text: string, undo: Step['undo'], short = text): void {
  const step = remember(short, undo);
  app().set({ toast: { text, action: { label: 'Undo', run: () => take(step) } } });
}
/** Shows what happened, and offers to take it back. `short` leaves out what is only true until then. */
export async function done(text: string, undo: Step['undo'], short?: string): Promise<void> {
  await show();
  offer(text, undo, short);
}

// ---- notes --------------------------------------------------------------------------------------

export async function moveNotes(ids: string[], to: Destination): Promise<void> {
  const made = 'name' in to ? (await library.saveNotebook({ name: to.name })).id : null;
  const id = made ?? (to as { id: string }).id;
  const moved = await library.move(ids, id);
  if (!moved.length) return app().refresh();
  app().setLook({ recentBooks: [id, ...app().look.recentBooks.filter((b) => b !== id)].slice(0, 4) });
  await app().refresh();
  const name = app().notebooks.find((b) => b.id === id)?.name ?? 'Inbox';
  await done(said(moved.length, `moved to ${name}`), async () => {
    await library.moveBack(moved, id);
    if (made) await library.removeNotebook(made);
  });
}

export async function pinNotes(ids: string[], on: boolean): Promise<void> {
  const before = await library.pin(ids, on);
  if (before.length) await done(said(before.length, on ? 'pinned' : 'unpinned'), () => library.setPins(before));
}

export async function addTag(ids: string[], tag: string): Promise<void> {
  const change = await library.tagNotes(ids, tag);
  if (!change.on.length) {
    app().set({ toast: { text: ids.length === 1 ? 'It has this tag already' : 'They have this tag already' } });
    return;
  }
  const count = change.on.length;
  const name = `#${change.on[0]![1]}`;
  await done(count === 1 ? `${name} added` : `${name} added to ${many(count)}`, () => library.undoTags(change));
}

/** The note that stands after the last of these in the list, or else before the first. */
function neighbour(ids: string[]): string | null {
  const gone = new Set(ids);
  const rows = app().list.notes;
  const at = rows.findIndex((n) => n.id === app().spot.noteId);
  const after = rows.slice(at + 1).find((n) => !gone.has(n.id));
  return (after ?? rows.slice(0, Math.max(0, at)).findLast((n) => !gone.has(n.id)))?.id ?? null;
}

export async function trashNotes(ids: string[]): Promise<void> {
  await flushAll(); // the last words go with them
  const { noteId, place } = app().spot;
  const open = noteId && ids.includes(noteId) ? noteId : null;
  const next = open ? neighbour(ids) : null;
  const trashed = await library.trash(ids);
  if (open) app().go(place, next);
  if (!trashed.length) return app().refresh();
  await done(said(trashed.length, 'moved to trash'), async () => {
    await library.restore(trashed);
    if (open) app().go(place, open);
  });
}

export async function restoreNotes(ids: string[]): Promise<void> {
  const back = await library.restore(ids);
  if (!back.length) return app().refresh();
  // An open note that comes back, or goes again, is told by `touch`: it can be written in again, or not.
  await done(said(back.length, 'restored'), () => library.trashAgain(back));
}

export async function duplicateNote(id: string): Promise<void> {
  // The copy is made from the library, so what is typed has to be there first.
  if (!(await flushAll())) {
    app().set({ news: 'No copy was made: some words are not saved yet. Try again once they are.' });
    return;
  }
  const from = app().spot;
  const copy = await library.duplicate(id);
  app().openNote(copy);
  await done('Copy made', async () => {
    await flushAll(); // what was typed into the copy goes into the trash with it
    await library.trash([copy]);
    app().go(from.place, from.noteId);
  });
}

// ---- notebooks and spaces ------------------------------------------------------------------------

const isAt = (p: Place, key: 'notebookId' | 'spaceId', id: string) => p.view === 'notes' && p.where[key] === id;

export async function renameNotebook(book: Notebook, name: string): Promise<void> {
  const next = name.trim();
  if (!next || next === book.name) return;
  await library.saveNotebook({ id: book.id, name: next });
  await done(`Renamed to “${next}”`, () => library.saveNotebook({ id: book.id, name: book.name }));
}

export async function renameSpace(space: Space, name: string): Promise<void> {
  const next = name.trim();
  if (!next || next === space.name) return;
  await library.saveSpace({ id: space.id, name: next });
  await done(`Renamed to “${next}”`, () => library.saveSpace({ id: space.id, name: space.name }));
}

export async function deleteNotebook(book: Notebook): Promise<void> {
  await flushAll();
  const here = isAt(app().spot.place, 'notebookId', book.id);
  const ids = await library.removeNotebook(book.id);
  app().movePlaces((p) => (isAt(p, 'notebookId', book.id) ? ALL : p));
  const moved = book.count ? `. Its ${book.count === 1 ? 'note is' : `${many(book.count)} are`} in the Inbox` : '';
  const undo = async () => {
    await library.bringNotebookBack(book.id, ids);
    if (here) app().go(inNotebook(book));
  };
  await done(`“${book.name}” deleted${moved}`, undo, `“${book.name}” deleted`);
}

export async function deleteSpace(space: Space): Promise<void> {
  const here = isAt(app().spot.place, 'spaceId', space.id);
  const ids = await library.removeSpace(space.id);
  app().movePlaces((p) => (isAt(p, 'spaceId', space.id) ? ALL : p));
  const undo = async () => {
    await library.bringSpaceBack(space.id, ids);
    if (here) app().go(inSpace(space));
  };
  await done(`“${space.name}” deleted. Its notebooks stay`, undo, `“${space.name}” deleted`);
}

/** Puts a notebook into a space, into none, or into a new one of this name. */
export async function moveNotebook(book: Notebook, to: { id: string | null } | { name: string }): Promise<void> {
  const made = 'name' in to ? (await library.saveSpace({ name: to.name })).id : null;
  const spaceId = made ?? (to as { id: string | null }).id;
  if (spaceId === book.spaceId) return;
  await library.saveNotebook({ id: book.id, name: book.name, spaceId });
  await app().refresh();
  const space = app().spaces.find((s) => s.id === spaceId);
  await done(space ? `“${book.name}” moved to ${space.name}` : `“${book.name}” is in no space now`, async () => {
    await library.saveNotebook({ id: book.id, name: book.name, spaceId: book.spaceId });
    if (made) await library.removeSpace(made);
  });
}

/** A new order of the notebooks, and with it perhaps another space for one of them. */
export async function arrangeNotebooks(ids: string[], book: Notebook, spaceId: string | null): Promise<void> {
  const before = app().notebooks.map((b) => b.id);
  const moves = spaceId !== book.spaceId;
  if (!moves && ids.join() === before.join()) return;
  if (moves) await library.saveNotebook({ id: book.id, name: book.name, spaceId });
  await library.order('notebooks', ids);
  await done(`“${book.name}” moved`, async () => {
    if (moves) await library.saveNotebook({ id: book.id, name: book.name, spaceId: book.spaceId });
    await library.order('notebooks', before);
  });
}

export async function arrangeSpaces(ids: string[], space: Space): Promise<void> {
  const before = app().spaces.map((s) => s.id);
  if (ids.join() === before.join()) return;
  await library.order('spaces', ids);
  await done(`“${space.name}” moved`, () => library.order('spaces', before));
}

// ---- tags ----------------------------------------------------------------------------------------

/** The places of a renamed tag, or back again. */
function follow(from: string, to: string): void {
  app().movePlaces((p) => {
    const tag = p.view === 'notes' ? p.where.tag : undefined;
    if (tag === undefined || (tag !== from && !tag.startsWith(`${from}/`))) return p;
    return withTag(to + tag.slice(from.length));
  });
}

export async function renameTag(path: string, typed: string): Promise<void> {
  const name = tagName(typed);
  if (!name || name === path) return;
  await flushAll();
  const met = app().tags.some((t) => t.path === name);
  const change: TagChange = await library.renameTag(path, name);
  follow(path, name);
  await done(met ? `#${path} and #${name} are one tag now` : `Renamed to #${name}`, async () => {
    await library.undoTags(change);
    // Where the two became one, one cannot tell which of them a place was about.
    if (!met) follow(name, path);
  });
}

export async function deleteTag(path: string): Promise<void> {
  await flushAll();
  const here = app().spot.place;
  const change = await library.removeTagEverywhere(path);
  app().movePlaces((p) => (p.view === 'notes' && p.where.tag === path ? ALL : p));
  const off = change.notes ? ` and taken off ${many(change.notes)}` : '';
  await done(`#${path} deleted${off}`, async () => {
    await library.undoTags(change);
    if (here.view === 'notes' && here.where.tag === path) app().go(here);
  });
}

// ---- the sidebar ---------------------------------------------------------------------------------

export function setSections(next: unknown, text: string): void {
  const before = app().settings.sections ?? null;
  app().setSetting('sections', next);
  offer(text, () => app().setSetting('sections', before));
}

/** Opens the section a new row will stand in, and starts typing its name. */
function name(row: string, section: SectionId = 'notebooks'): void {
  const { look, settings, setLook, setSetting, set } = app();
  setLook({ folded: look.folded.filter((id) => id !== section) });
  const sections = readSections(settings.sections);
  if (sections.hidden.includes(section))
    setSetting('sections', { ...sections, hidden: sections.hidden.filter((id) => id !== section) });
  set({ editing: row });
}

export async function newNotebook(spaceId: string | null): Promise<void> {
  const book = await library.saveNotebook({ name: 'New notebook', spaceId });
  await app().refresh();
  name(`notebook:${book.id}`);
}

export async function newSpace(): Promise<void> {
  const space = await library.saveSpace({ name: 'New space' });
  await app().refresh();
  name(`space:${space.id}`);
}

// ---- saved searches ------------------------------------------------------------------------------

/** Keeps a search in the sidebar, opens it and starts typing its name. One that is there already is opened. */
export async function saveSearch(query: string): Promise<void> {
  const known = app().searches.some((s) => s.query === query.trim());
  const saved = await library.saveSearch({ query });
  await app().refresh();
  app().go(searchPlace(saved.query, saved.name));
  if (!known) name(`search:${saved.id}`, 'searches');
}

/** The places of a search under its old name take the new one. */
function renamed(search: SavedSearch, from: string, to: string): void {
  const old = searchPlace(search.query, from);
  app().movePlaces((p) => (samePlace(p, old) ? searchPlace(search.query, to) : p));
}

export async function renameSearch(search: SavedSearch, typed: string): Promise<void> {
  const next = typed.trim();
  if (!next || next === search.name) return;
  await library.saveSearch({ ...search, name: next });
  renamed(search, search.name, next);
  await done(`Renamed to “${next}”`, async () => {
    await library.saveSearch(search);
    renamed(search, next, search.name);
  });
}

export async function deleteSearch(search: SavedSearch): Promise<void> {
  const place = searchPlace(search.query, search.name);
  const here = samePlace(app().spot.place, place);
  await library.removeSearch(search.id);
  app().movePlaces((p) => (samePlace(p, place) ? ALL : p));
  await done(
    `“${search.name}” deleted. Its notes stay`,
    async () => {
      await library.saveSearch(search);
      if (here) app().go(place);
    },
    `“${search.name}” deleted`,
  );
}

export async function arrangeSearches(ids: string[], search: SavedSearch): Promise<void> {
  const before = app().searches.map((s) => s.id);
  if (ids.join() === before.join()) return;
  await library.order('searches', ids);
  await done(`“${search.name}” moved`, () => library.order('searches', before));
}
