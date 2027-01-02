/* What is on the screen, and how to go from one place to another. No component keeps
   a copy of a note or a list: the library holds the truth, this holds what is shown. */

import { create } from 'zustand';
import type { Listed, NoteHead, SavedSearch } from '../../main/library/library';
import type { Notebook, Space, Tag, Task } from '../../main/library/places';
import type { Sort, Where } from '../../main/library/search';
import type { AgentNews } from '../../shared/agent';
import type { Why } from '../../shared/api';
import { narrowed, parseQuery } from '../../shared/search/parse';
import { couldNot } from '../../shared/trouble';
import { library } from './library';
import { ask } from './ask';
import { asking } from './asking';
import { applyLook, keepLook, opened, readLook, type Look } from './look';
import type { SaveState } from './saver';
import { pastesDone } from '../../editor/plugins/paste';
import { allSaved, flushAll, keepAside, keepSetting, onSaving, unkeptSettings } from './savers';
import { asTrouble } from './trouble';

export type Place = { view: 'home' } | { view: 'tasks' } | { view: 'notes'; name: string; where: Where };
/** Where one is: a place, and the note open there. `draft` is a new note that is not in the library yet. */
export interface Spot {
  place: Place;
  noteId: string | null;
  draft?: { notebookId: string };
  /** Only in Back and Forward: how far the note was scrolled where a link to a heading was pressed. */
  scroll?: number;
}
export type Dialog =
  | 'search'
  | 'settings'
  | 'history'
  | 'comments'
  | 'outline'
  | 'copies'
  | 'bring'
  | 'back'
  | 'files'
  | 'web'
  | 'picture'
  | 'words'
  | 'customize'
  | 'print'
  | 'export'
  | null;
/** What to do once a note is open: light the words of a search, or go to a heading. */
export interface Arrive {
  id: string;
  find?: string;
  anchor?: string;
  /** Back to where a link was pressed. */
  scroll?: number;
}

export const HOME: Place = { view: 'home' };
export const ALL: Place = { view: 'notes', name: 'Notes', where: {} };
export const inNotebook = (b: Notebook): Place => ({ view: 'notes', name: b.name, where: { notebookId: b.id } });
export const inSpace = (s: Space): Place => ({ view: 'notes', name: s.name, where: { spaceId: s.id } });
export const withTag = (tag: string): Place => ({ view: 'notes', name: `#${tag}`, where: { tag } });
export const CLIPS: Place = { view: 'notes', name: 'Clips', where: { clips: true } };
export const TRASH: Place = { view: 'notes', name: 'Trash', where: { trashed: true } };
/** The notes a search finds, as a list of its own. */
export const searchPlace = (query: string, name = `“${query}”`): Place => ({
  view: 'notes',
  name,
  where: { query, ...(parseQuery(query).is.includes('trashed') ? { trashed: true } : {}) },
});
export const isSearch = (p: Place): boolean => p.view === 'notes' && p.where.query !== undefined;
/** Whether words are typed in it: then its notes stand best match first, and they are lit in an opened note. */
export const hasWords = (query: string): boolean => {
  const { words, phrases } = parseQuery(query);
  return words.length + phrases.length > 0;
};
/** A list shows this many notes at first, and this many more each time its end comes near. */
export const PAGE = 200;
/** What a list asks the library for: the place, narrowed by what is typed in its filter. */
export const listWhere = (where: Where, filter: string | null): Where => {
  if (!filter?.trim()) return where;
  // A search narrowed stays in its order; another list keeps the order it has.
  if (where.query) return { ...where, query: narrowed(where.query, filter) };
  return { ...where, query: filter, keepOrder: true };
};
/** The name of a place as it is now: a notebook or space may have been renamed since one went there. */
export function placeName(place: Place & { view: 'notes' }, notebooks: Notebook[], spaces: Space[]): string {
  const { notebookId, spaceId } = place.where;
  const named = notebookId ? notebooks.find((b) => b.id === notebookId) : spaces.find((s) => s.id === spaceId);
  return named?.name ?? place.name;
}
export const inTrash = (p: Place): boolean => p.view === 'notes' && p.where.trashed === true;
export interface Toast {
  text: string;
  action?: { label: string; run: () => void | Promise<void> };
}
/** The same notes, whatever the place was called when one went there. */
export const placeKey = (p: Place): string => `${p.view} ${p.view === 'notes' ? JSON.stringify(p.where) : ''}`;
export const samePlace = (a: Place, b: Place) => placeKey(a) === placeKey(b);

interface App {
  spot: Spot;
  past: Spot[];
  next: Spot[];
  spaces: Space[];
  notebooks: Notebook[];
  tags: Tag[];
  tasks: Task[];
  searches: SavedSearch[];
  pinned: NoteHead[];
  recent: NoteHead[];
  settings: Record<string, unknown>;
  list: Listed;
  /** The place the list was read for. Until the answer for another place is here, its rows are not shown:
      they are other notes. */
  listOf: string;
  /** How many rows of the list are loaded. */
  limit: number;
  /** What stands in the list's filter; null while the field is closed. */
  filter: string | null;
  /** The notes chosen in the list, to do one thing with all of them. */
  chosen: string[];
  /** How many notes were clipped from elsewhere. */
  clips: number;
  /** The row of the sidebar whose name is being typed: "notebook:…", "space:…" or "tag:…". */
  editing: string | null;
  /** Put the caret into this note as soon as it is open. */
  enter: string | null;
  /** Waits for the note it names to be open. */
  arrive: Arrive | null;
  /** Counts up when something beside the words of notes changed, so that the open note looks again. */
  touched: number;
  sort: Sort;
  look: Look;
  full: boolean;
  dialog: Dialog;
  /** The group Settings opens with; null: the first. */
  settingsAt: string | null;
  saving: SaveState;
  /** Why saving fails, while it does. */
  why: Why | null;
  /** Something else that went wrong, said until it is closed. */
  news: string | null;
  toast: Toast | null;
  /** Counts up to have the open note read from the library again. */
  opened: number;
  reopen: () => void;

  start: () => Promise<void>;
  go: (place: Place, noteId?: string | null) => void;
  openNote: (id: string, then?: Omit<Arrive, 'id'>) => void;
  /** A press on a link to a heading: its note opens with the heading at the top, and Back comes back here. */
  openHeading: (id: string, anchor: string) => void;
  newNote: () => void;
  back: () => void;
  forward: () => void;
  /** Reads the list and the sidebar again, after something in the library changed. */
  refresh: () => Promise<void>;
  /** After a save, or when another note of the same list is opened: only words, titles and times can have
      changed, so only the first rows are read again, and no places. */
  freshen: (saved?: string) => Promise<void>;
  loadMore: () => Promise<void>;
  setSort: (sort: Sort) => void;
  setFilter: (filter: string | null) => void;
  touch: () => void;
  /** Changes places that are gone or have another name, here and in Back and Forward. */
  movePlaces: (to: (place: Place) => Place) => void;
  setLook: (look: Partial<Look>) => void;
  /** Keeps which note was opened, for "Recent notes". Nothing of the note is touched. */
  noteOpened: (id: string) => void;
  setSetting: (key: string, value: unknown) => void;
  set: (
    part: Partial<
      Pick<App, 'full' | 'dialog' | 'settingsAt' | 'news' | 'toast' | 'chosen' | 'editing' | 'enter' | 'arrive'>
    >,
  ) => void;
}

/** How far the open note is scrolled. The note's view says it. */
export const notePane: { scrolled: () => number } = { scrolled: () => 0 };
/** Saves every word that is waiting. Answers whether nothing is left to save. */
export const openNoteSaver: { flush: () => Promise<boolean> } = { flush: flushAll };
/** Other places that hold words which are not saved yet. Each is asked when the window closes. */
export const beforeClosing = new Set<() => void>();
/** What has to be finished before the window closes: a recording that runs. */
export const closing = new Set<() => Promise<unknown>>();
/** The note a recording is being made for: empty as it looks, it is not put away. */
export const keptOpen: { note: string | null } = { note: null };
/** Told when the computer is about to sleep. */
export const sleeping = new Set<() => void>();

/** Told how far the bringing in of old notes is, and that of notes from the Drive copy, while either goes on. */
export const bringing: {
  tell?: (done: number, total: number, ink: boolean) => void;
  back?: (done: number, total: number) => void;
} = {};
/** Told what the main process asks for an AI app (`state/agent.ts`). */
export const agent: { news?: (news: AgentNews) => void } = {};
/** Told how many notes are on the pages so far, and how many an export has written. */
export const printing: { tell?: (done: number, total: number) => void } = {};
export const exporting: { tell?: (done: number, total: number) => void } = {};
/** Told how far files coming in are, and that Windows gave Aven files. */
export const importing: {
  tell?: (news: { phase: 'look' | 'bring'; done: number; total: number; notes: number }) => void;
  opened?: () => void;
  web?: (done: number, total: number) => void;
} = {};

/** The notes opened last, the last first; where fewer were opened, those changed last follow. */
const RECENT = 12;
async function readRecent(look: Look): Promise<NoteHead[]> {
  const [seen, changed] = await Promise.all([
    library.heads(look.opened.slice(0, RECENT).map((o) => o.id)),
    library.list({ byTimeOnly: true }, 'updated', RECENT),
  ]);
  const ids = new Set(seen.map((n) => n.id));
  return [...seen, ...changed.notes.filter((n) => !ids.has(n.id))].slice(0, RECENT);
}

/** The note made in this visit, while it is open. */
let fresh: string | null = null;
/** Saves everything, then puts the new note away if nothing came of it. Answers as a flush does. */
async function leaveFresh(): Promise<boolean> {
  const id = fresh;
  fresh = null;
  const clean = await openNoteSaver.flush();
  // While words cannot be saved, what the library holds is not what was typed: leave it alone.
  if (clean && id && id !== keptOpen.note) await library.trashIfEmpty(id);
  return clean;
}

export const useApp = create<App>((set, get) => {
  const show = (spot: Spot, rest: Partial<App>) => {
    // A new note that is left with nothing in it is not kept in the lists.
    if (fresh && spot.noteId !== fresh) void leaveFresh().then(() => get().refresh());
    else void openNoteSaver.flush();
    if (spot.draft) fresh = spot.noteId;
    // In another place the list starts from its top, unfiltered and with nothing chosen.
    const list = samePlace(spot.place, get().spot.place)
      ? {}
      : { limit: PAGE, filter: null, chosen: [], list: { notes: [], total: 0 } };
    set({ spot, dialog: null, arrive: null, ...list, ...rest });
    // Places and counts are as they were while one stays in a list; whatever changes them asks itself.
    void (Object.keys(list).length ? get().refresh() : get().freshen(spot.noteId ?? undefined));
  };
  const step = (from: 'past' | 'next', to: 'past' | 'next') => {
    const popped = get()[from].at(-1);
    if (!popped) return;
    const { scroll, ...spot } = popped;
    // A step back to where a link to a heading was pressed, and on again, keeps both places.
    const here = scroll === undefined ? get().spot : { ...get().spot, scroll: notePane.scrolled() };
    const arrive = scroll !== undefined && spot.noteId ? { id: spot.noteId, scroll } : null;
    show(spot, { [from]: get()[from].slice(0, -1), [to]: [...get()[to], here], arrive });
  };
  const visit = (spot: Spot) => {
    if (JSON.stringify(spot) !== JSON.stringify(get().spot))
      show(spot, { past: [...get().past, get().spot].slice(-100), next: [] });
  };
  let asked = 0;
  let freshened = 0;
  let settingsChanged = 0;
  return {
    spot: { place: HOME, noteId: null },
    past: [],
    next: [],
    spaces: [],
    notebooks: [],
    tags: [],
    tasks: [],
    searches: [],
    pinned: [],
    recent: [],
    settings: {},
    list: { notes: [], total: 0 },
    listOf: '',
    limit: PAGE,
    filter: null,
    chosen: [],
    clips: 0,
    editing: null,
    enter: null,
    arrive: null,
    touched: 0,
    sort: 'updated',
    look: readLook(),
    full: false,
    dialog: null,
    settingsAt: null,
    saving: 'saved',
    why: null,
    news: null,
    toast: null,
    opened: 0,
    reopen: () => set({ opened: get().opened + 1 }),

    start: async () => {
      applyLook(get().look);
      onSaving((saving, why) => set({ saving, why }));
      window.aven.onNews((news) => {
        if (news.about === 'ai') asking.piece?.(news.id, news.text);
        else if (news.about === 'old') bringing.tell?.(news.done, news.total, news.ink === true);
        else if (news.about === 'back') bringing.back?.(news.done, news.total);
        else if (news.about === 'print') printing.tell?.(news.done, news.total);
        else if (news.about === 'export') exporting.tell?.(news.done, news.total);
        else if (news.about === 'voice') for (const stop of sleeping) stop();
        else if (news.about === 'import') importing.tell?.(news);
        else if (news.about === 'opened') importing.opened?.();
        else if (news.about === 'web') importing.web?.(news.done, news.total);
        else if (news.about === 'agent') agent.news?.(news);
        else set({ news: news.text });
      });
      window.aven.onFlush(async () => {
        // A picture still being written goes into its note first; a few seconds at the most.
        const finished = Promise.all([pastesDone(), ...[...closing].map((end) => end())]);
        await Promise.race([finished, new Promise((done) => setTimeout(done, 3000))]);
        for (const save of beforeClosing) save();
        // Words that already failed to be saved are put aside before they are tried again. On a held
        // file each try takes a second, and the person may not wait for all of them.
        if (get().saving === 'trouble') await keepAside();
        // An empty note that could not be put away is no reason to say that words are not saved.
        if (await leaveFresh().catch(allSaved)) return 'saved';
        const kept = await keepAside();
        return allSaved() ? 'saved' : kept ? 'kept' : 'lost';
      });
      // A library that opens but cannot be read still gives a window, which says why.
      await get()
        .refresh()
        .catch((e: unknown) => set({ news: couldNot(asTrouble(e).why) }));
      // Files that Windows gave Aven at its start are looked at once the notes are there.
      if (await ask('import.waiting').catch(() => false)) importing.opened?.();
    },
    go: (place, noteId = null) => visit({ place, noteId }),
    openNote: (id, then) => {
      const { place } = get().spot;
      visit({ place: place.view === 'notes' && !inTrash(place) ? place : ALL, noteId: id });
      // The note may be the open one already; then nothing was gone to, and the dialog is still there.
      set({ dialog: null, ...(then ? { arrive: { id, ...then } } : {}) });
    },
    openHeading: (id, anchor) => {
      const { spot, past } = get();
      // In the note that is open only the place in it changes.
      const place = spot.place.view === 'notes' && !inTrash(spot.place) ? spot.place : ALL;
      const to = id === spot.noteId ? spot : { place, noteId: id };
      show(to, { past: [...past, { ...spot, scroll: notePane.scrolled() }].slice(-100), next: [] });
      set({ arrive: { id, anchor } });
    },
    newNote: () => {
      const { place } = get().spot;
      // Not in the trash, nor in a search: a new note would not be seen there.
      const here = place.view === 'notes' && !inTrash(place) && !isSearch(place) ? place : ALL;
      const { notebookId, spaceId } = here.where;
      const inside = spaceId ? get().notebooks.find((b) => b.spaceId === spaceId)?.id : undefined;
      visit({ place: here, noteId: crypto.randomUUID(), draft: { notebookId: notebookId ?? inside ?? 'inbox' } });
    },
    back: () => step('past', 'next'),
    forward: () => step('next', 'past'),
    refresh: async () => {
      const mine = (asked += 1);
      const changes = settingsChanged;
      const { place } = get().spot;
      const [list, all, pinned, clipped, spaces, notebooks, tags, tasks, settings, searches] = await Promise.all([
        place.view === 'notes'
          ? library.list(listWhere(place.where, get().filter), get().sort, get().limit)
          : get().list,
        readRecent(get().look),
        library.list({ pinned: true }, 'updated', 100_000),
        library.list({ clips: true }, 'updated', 0), // its number only
        library.spaces(),
        library.notebooks(),
        library.tags(),
        library.tasks(),
        library.settings(),
        library.searches(),
      ]);
      // Only the newest answer counts: a slow one must never put an old list back.
      if (mine !== asked) return;
      if (place.view === 'notes') set({ listOf: placeKey(place) });
      set({ list, recent: all, pinned: pinned.notes, clips: clipped.total, spaces, notebooks, tags, tasks, searches });
      // Nor may it put back a setting that was changed here while it was on its way.
      // Nor may it hide words that could not be written and are only in this window.
      if (changes === settingsChanged) set({ settings: { ...settings, ...unkeptSettings() } });
    },
    freshen: async (saved) => {
      const before = asked;
      const mine = (freshened += 1);
      const { spot, filter, sort } = get();
      const { place } = spot;
      const [first, all, pinned] = await Promise.all([
        place.view === 'notes' ? library.list(listWhere(place.where, filter), sort, PAGE) : null,
        readRecent(get().look),
        library.list({ pinned: true }, 'updated', 100_000),
      ]);
      // A full reading that began since brings all of this and more.
      if (before !== asked || mine !== freshened) return;
      set({ recent: all, pinned: pinned.notes });
      const { list, limit, listOf } = get();
      if (place.view !== 'notes' || !first || listOf !== placeKey(place)) return;
      if (limit <= PAGE) {
        set({ list: first });
        return;
      }
      // The rows loaded beyond the first ones stay as they are, but for one that was saved and stands down there.
      const top = new Set(first.notes.map((n) => n.id));
      let rest = list.notes.filter((n) => !top.has(n.id));
      if (saved && !top.has(saved) && rest.some((n) => n.id === saved)) {
        const now = await library.readNote(saved).catch(() => null);
        if (before !== asked || mine !== freshened) return;
        if (now) rest = rest.map((n) => (n.id === saved ? now : n));
      }
      set({ list: { ...first, notes: [...first.notes, ...rest] } });
    },
    loadMore: async () => {
      const { limit, list } = get();
      // Only when what was asked for has come, and there is more.
      if (list.notes.length < limit || list.notes.length >= list.total) return;
      set({ limit: limit + PAGE });
      await get().refresh();
    },
    setSort: (sort) => {
      set({ sort });
      void get().refresh();
    },
    setFilter: (filter) => {
      set({ filter, chosen: [], limit: PAGE });
      void get().refresh();
    },
    touch: () => set({ touched: get().touched + 1 }),
    movePlaces: (to) => {
      const moved = (s: Spot): Spot => ({ ...s, place: to(s.place) });
      set({ spot: moved(get().spot), past: get().past.map(moved), next: get().next.map(moved) });
    },
    setLook: (part) => {
      const look = { ...get().look, ...part };
      set({ look });
      applyLook(look);
    },
    noteOpened: (id) => {
      const look = { ...get().look, opened: opened(get().look.opened, id, Date.now()) };
      set({ look });
      keepLook(look);
    },
    setSetting: (key, value) => {
      settingsChanged += 1;
      set({ settings: { ...get().settings, [key]: value } });
      void keepSetting(key, value);
    },
    set: (part) => set(part),
  };
});
