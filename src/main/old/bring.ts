/* Brings an old library into this one. In small steps, each whole by itself, so that it can be stopped
   or cut off after any of them and goes on where it was: what is here already is passed over. */

import { setImmediate as breathe } from 'node:timers/promises';
import type { BroughtIn, LeaveOut, OldFrom, OldLook, WorthALook } from '../../shared/old';
import { sameLetters } from '../../shared/legacy/check';
import { overPicture } from '../../shared/legacy/strokes';
import type { Library, OldText } from '../library/library';
import { why } from '../library/trouble';
import { fileFrom, kindOf, pictureUnder, strokesOf } from './files';
import { sourceOf, titles, turnBody, turnLook, turnNote, type TurnHelp } from './turn';
import {
  CannotRead,
  day,
  INK,
  isEmpty,
  isSample,
  isSampleTask,
  list,
  REVISIONS,
  revisionsOf,
  strings,
  text,
  time,
  Unknown,
  wordsOf,
  type OldLibrary,
  type OldNote,
  type OldRecord,
} from './types';

/** Things in `meta` that this app has a place for. */
const META = new Set(['scratchpads', 'savedSearches', 'notebookOrder', 'spaces']);
/** The key of a service must not get into `legacy`: phase 11 fetches it by itself. */
const SECRET = /key|secret|token|password|gemini|supabase|config|theme/i;

const withInk = (old: OldLibrary): Set<string> => {
  const notes = new Set(old.notes.map((n) => n.id));
  return new Set(
    old.attachments
      .filter((a) => a.startsWith(INK))
      .map((a) => a.slice(INK.length))
      .filter((id) => notes.has(id)),
  );
};
/** One file that cannot be read is passed over and counted. If the reader itself is gone, all of it stops. */
const notThatOne = (e: unknown): null => {
  if (e instanceof CannotRead) throw e;
  return null;
};
/** The old texts of each note that would be empty without them. */
async function pastOf(old: OldLibrary, n: OldNote, ink: Set<string>): Promise<OldRecord[]> {
  const id = `${REVISIONS}${n.id}`;
  if (!isEmpty(n, ink.has(n.id), []) || !old.attachments.includes(id)) return [];
  return revisionsOf((await old.one(id))?.facts);
}

/** What there is, in numbers. Nothing is written. */
export async function lookAt(old: OldLibrary, from: OldFrom, library: Library): Promise<OldLook> {
  const ink = withInk(old);
  let empty = 0;
  let here = 0;
  for (const n of old.notes) {
    if (!isSample(n) && isEmpty(n, ink.has(n.id), await pastOf(old, n, ink))) empty += 1;
    if (library.knowsOld('note', n.id, JSON.stringify(n), true)) here += 1;
    await breathe();
  }
  return {
    ok: true,
    from,
    notes: old.notes.length,
    notebooks: old.notebooks.length,
    files: old.attachments.filter((a) => !a.startsWith(INK) && !a.startsWith(REVISIONS)).length,
    withInk: ink.size,
    empty,
    samples: old.notes.filter(isSample).length,
    inTrash: old.notes.filter((n) => n.deleted).length,
    here,
  };
}

const newReport = (at: number, from: OldFrom): BroughtIn => ({
  at,
  from,
  seconds: 0,
  stopped: false,
  old: {
    notes: 0,
    inTrash: 0,
    notebooks: 0,
    spaces: 0,
    tasks: 0,
    searches: 0,
    pads: 0,
    pictures: 0,
    recordings: 0,
    documents: 0,
    drawings: 0,
    withInk: 0,
    comments: 0,
    versions: 0,
  },
  notes: {
    added: 0,
    renewed: 0,
    beside: 0,
    here: 0,
    empty: 0,
    samples: 0,
    samplesTrashed: 0,
    checked: 0,
    differ: 0,
    failed: 0,
  },
  files: { added: 0, missing: 0, unread: 0 },
  comments: { added: 0, unplaced: 0 },
  versions: 0,
  notebooks: 0,
  spaces: 0,
  tasks: 0,
  searches: 0,
  pads: 0,
  documents: [],
  loose: 0,
  unknown: [],
  look: [],
  unchanged: false,
});

interface Going {
  leave: LeaveOut;
  from: OldFrom;
  /** Whether to stop now. Asked between any two steps. */
  stop: () => boolean;
  tell: (done: number, total: number) => void;
}

export async function bringIn(library: Library, old: OldLibrary, going: Going): Promise<BroughtIn> {
  return new Bringing(library, old, going).run();
}

class Bringing {
  private readonly began = Date.now();
  private readonly report: BroughtIn;
  private readonly unknown = new Unknown();
  private readonly ink: Set<string>;
  private readonly mentioned = new Set<string>();
  private readonly look: WorthALook[] = [];
  /** Old picture id: pen marks that lay over it. */
  private readonly over = new Map<string, unknown[]>();
  private files = new Map<string, string>();
  /** Names of documents, and ids of the rest, to find what no note mentions. */
  private readonly documents = new Map<string, string>();
  private readonly others = new Set<string>();
  private copied = false;
  private done = 0;
  private readonly total: number;

  constructor(
    private readonly library: Library,
    private readonly old: OldLibrary,
    private readonly going: Going,
  ) {
    this.report = newReport(this.began, going.from);
    this.ink = withInk(old);
    this.total = old.attachments.length + old.notes.length;
  }

  async run(): Promise<BroughtIn> {
    const { report, library } = this;
    const homes = await this.places();
    const finished = (await this.attachments()) && (await this.notes(homes));
    if (finished) await this.rest();
    report.stopped = !finished;
    const before = library.settings().broughtIn as BroughtIn | undefined;
    // One that was stopped and went on is told as one.
    if (before?.stopped && before.from === report.from) addUp(report, before);
    // A note keeps its line until it is right: the next time its record is passed over.
    const again = (before?.look ?? []).filter(
      (l) =>
        ['differs', 'cut', 'plain'].includes(l.why) &&
        library.has(l.noteId) &&
        !this.look.some((x) => x.noteId === l.noteId),
    );
    const missing = library.missingFiles().map((m): WorthALook => ({ ...m, why: 'missing' }));
    report.look = [...missing, ...this.look, ...again];
    report.files.missing = missing.reduce((sum, m) => sum + (m.n ?? 0), 0);
    if (finished) {
      report.documents = [...this.documents].filter(([id]) => !this.mentioned.has(id)).map(([, name]) => name);
      report.loose = [...this.others].filter((id) => !this.mentioned.has(id)).length;
    }
    report.unknown = [...this.unknown.names].sort();
    // Everything is here by now: a folder that cannot be read any more must not take the report away.
    report.unchanged = await this.old.unchanged().catch(() => false);
    report.seconds = Math.round((Date.now() - this.began) / 1000);
    library.saveSetting('broughtIn', report);
    return report;
  }

  /** Before the first thing is written, and only if there is something to write. */
  private async copyFirst(): Promise<void> {
    if (this.copied) return;
    await this.library.copyBefore('bringing-in');
    this.copied = true;
  }
  private async step(): Promise<boolean> {
    this.done += 1;
    this.going.tell(this.done, this.total);
    await breathe();
    return !this.going.stop();
  }

  private async places(): Promise<Map<string, string>> {
    const { old, report, library } = this;
    const order = strings(old.meta.notebookOrder);
    const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    const notebooks = old.notebooks
      .filter((b) => !b.deleted)
      .sort((a, b) => place(a.id) - place(b.id))
      .map((b) => {
        this.unknown.see('notebook', b);
        return { id: b.id, name: text(b.name), record: JSON.stringify(b), createdAt: time(b.createdAt) };
      });
    const spaces = list((old.meta.spaces as OldRecord | undefined)?.items ?? old.meta.spaces)
      .filter((s) => text(s.id))
      .map((s) => ({
        id: text(s.id),
        name: text(s.name),
        record: JSON.stringify(s),
        createdAt: null,
        notebookIds: strings(s.notebookIds),
      }));
    report.old.notebooks = notebooks.length;
    report.old.spaces = spaces.length;
    const fresh =
      notebooks.some((b) => !library.knowsOld('notebook', b.id, b.record, false)) ||
      spaces.some((s) => !library.knowsOld('space', s.id, s.record, false));
    if (fresh) await this.copyFirst();
    const made = library.bringPlaces(notebooks, spaces);
    report.notebooks = made.notebooks;
    report.spaces = made.spaces;
    return made.homes;
  }

  /** Pictures, recordings, documents, drawings, and the records of pen marks and older texts. */
  private async attachments(): Promise<boolean> {
    const { old, library, report } = this;
    this.files = library.broughtFiles();
    const ids = new Set(old.attachments.map((id) => id.toLowerCase()));
    for (const id of old.attachments) {
      const key = id.toLowerCase();
      const rows = library.oldRows('file', key);
      const last = rows.findLast((r) => r.newId);
      const known = last ? (JSON.parse(last.record) as OldRecord) : null;
      // The bytes of a picture never change. A drawing can be drawn on, so it is always read.
      const passed = known !== null && kindOf(known) !== 'drawing';
      const file = passed ? { facts: known, bytes: null } : await old.one(id).catch(notThatOne);
      if (!file) report.files.unread += 1;
      else {
        const { facts } = file;
        const kind = kindOf(facts);
        const record = JSON.stringify(facts);
        this.count(kind, facts, key);
        if (kind === 'pageInk' || kind === 'revisions') {
          const noteId = text(facts.noteId) || id.slice(id.indexOf(':') + 1);
          if (!library.knowsOld(kind, noteId, record, true)) {
            await this.copyFirst();
            library.keepOld(kind, noteId, record);
          }
        } else {
          const under = kind === 'drawing' ? pictureUnder(facts, (x) => x !== key && ids.has(x)) : null;
          const strokes = strokesOf(facts);
          const width = Number(facts.width);
          if (strokes.length && width > 0 && (under || kind === 'picture')) {
            const on = under ?? key;
            this.over.set(on, [...(this.over.get(on) ?? []), ...overPicture(strokes, width)]);
          }
          if (!passed && !library.knowsOld('file', key, record, false)) await this.keepFile(key, record, file);
        }
      }
      if (!(await this.step())) return false;
    }
    return true;
  }
  private count(kind: ReturnType<typeof kindOf>, facts: OldRecord, id: string): void {
    const n = this.report.old;
    this.unknown.see(kind === 'recording' ? 'audio' : kind === 'other' ? text(facts.kind) || 'other' : kind, facts);
    if (kind === 'picture') n.pictures += 1;
    else if (kind === 'recording') n.recordings += 1;
    else if (kind === 'drawing') n.drawings += 1;
    else if (kind === 'pageInk') n.withInk += this.ink.has(text(facts.noteId) || id.slice(INK.length)) ? 1 : 0;
    else if (kind === 'revisions') n.versions += revisionsOf(facts).length;
    else {
      n.documents += 1;
      this.documents.set(id, text(facts.name) || 'Document');
      return;
    }
    if (kind !== 'pageInk' && kind !== 'revisions') this.others.add(id);
  }
  private async keepFile(id: string, record: string, file: Parameters<typeof fileFrom>[0]): Promise<void> {
    const { library, report } = this;
    let made: ReturnType<typeof fileFrom> = null;
    try {
      made = fileFrom(file);
    } catch {
      // Its record is kept below, so that nothing of it is lost.
    }
    const before = this.files.get(id);
    if (!made) {
      report.files.unread += 1;
      // Without its bytes it must not be told as one that is kept in the library.
      if (!before) {
        this.documents.delete(id);
        this.others.delete(id);
      }
    }
    if (!made && library.knowsOld('file', id, record, true)) return;
    await this.copyFirst();
    const now = library.bringFile(id, record, made);
    if (!now) return;
    this.files.set(id, now);
    report.files.added += 1;
    // Notes that came earlier wait for it under its old id, or show the drawing as it was before.
    library.placeFile(id, now);
    if (before && before !== now) library.placeFile(before, now);
  }

  private async notes(homes: Map<string, string>): Promise<boolean> {
    const { old, library, report, going } = this;
    const find = titles(old.notes);
    const pinned = new Set(
      list((old.meta.spaces as OldRecord | undefined)?.items ?? old.meta.spaces).flatMap((s) =>
        strings(s.pinnedNoteIds),
      ),
    );
    const past = new Set(old.attachments.filter((a) => a.startsWith(REVISIONS)));
    report.old.notes = old.notes.length;
    report.old.inTrash = old.notes.filter((n) => n.deleted).length;
    for (const n of old.notes) {
      this.unknown.see('note', n);
      for (const b of list(n.boxes)) this.unknown.see('box', b);
      for (const r of list(n.recordings)) this.unknown.see('recording', r);
      for (const c of list(n.comments)) this.unknown.see('comment', c);
      report.old.comments += list(n.comments).length;
      const help: TurnHelp = {
        resolveNote: find(text(n.notebookId)),
        file: (id) => this.files.get(id.toLowerCase()) ?? null,
        ink: (id) => this.over.get(id.toLowerCase()) ?? null,
      };
      const record = JSON.stringify(n);
      const sample = isSample(n);
      const empty = going.leave.empty && !sample && isEmpty(n, this.ink.has(n.id), await pastOf(old, n, this.ink));
      if (sample) {
        report.notes.samples += 1;
        if (going.leave.samples) report.notes.samplesTrashed += 1;
      }
      if (empty) {
        report.notes.empty += 1;
        if (!library.knowsOld('note', n.id, record, true)) {
          await this.copyFirst();
          library.keepOld('note', n.id, record);
        }
      } else if (library.knowsOld('note', n.id, record, false)) {
        report.notes.here += 1;
        for (const id of turnNote(n, help).mentioned) this.mentioned.add(id);
      } else {
        await this.copyFirst();
        const revisions = past.has(`${REVISIONS}${n.id}`)
          ? revisionsOf((await old.one(`${REVISIONS}${n.id}`))?.facts)
          : [];
        await this.one(n, record, help, revisions, {
          home: homes.get(text(n.notebookId)) ?? 'inbox',
          pinned: n.pinned === true || pinned.has(n.id),
          trashed: Boolean(n.deleted) || (sample && going.leave.samples),
        });
      }
      if (!(await this.step())) return false;
    }
    return true;
  }

  private async one(
    n: OldNote,
    record: string,
    help: TurnHelp,
    revisions: OldRecord[],
    where: { home: string; pinned: boolean; trashed: boolean },
  ): Promise<void> {
    const { library, report } = this;
    const turned = turnNote(n, help);
    for (const id of turned.mentioned) this.mentioned.add(id);
    const updatedAt = time(n.updatedAt) ?? time(n.createdAt) ?? this.began;
    const versions: OldText['versions'] = [];
    for (const r of revisions) {
      const body = turnBody(text(r.body), help);
      for (const id of body.mentioned) this.mentioned.add(id);
      versions.push({ at: time(r.at) ?? updatedAt, title: text(r.title), doc: body.doc });
      await breathe(); // a long history must not hold up the window
    }
    const title = text(n.title);
    let came;
    try {
      came = library.bringNote(
        {
          record,
          note: {
            id: n.id,
            notebookId: where.home,
            title,
            doc: turned.doc,
            tags: strings(n.tags),
            kind: n.kind === 'clip' ? 'clip' : 'note',
            source: sourceOf(n) ?? undefined,
            page: turnLook(n),
            createdAt: time(n.createdAt) ?? updatedAt,
            updatedAt,
            pinnedAt: where.pinned ? updatedAt : null,
            trashedAt: where.trashed ? updatedAt : null,
          },
          comments: turned.comments,
          versions,
        },
        (a, b) => wordsOf(a) === wordsOf(b),
      );
    } catch (e) {
      // No room, or the file is held: nothing further can work now. Any other fault is this note's own.
      if (why(e) !== 'other') throw e;
      report.notes.failed += 1;
      return;
    }
    report.notes[came.how] += 1;
    if (came.how !== 'here') {
      report.comments.added += turned.comments.length;
      report.comments.unplaced += turned.unplaced;
      report.versions += versions.length;
      // Read again from the library, and held against the old record letter by letter.
      const now = library.readNote(came.id);
      const same = sameLetters(now.doc, turned.words) && (came.how === 'beside' || now.title === title);
      report.notes[same ? 'checked' : 'differ'] += 1;
      if (!same) this.look.push({ noteId: came.id, why: 'differs' });
    }
    if (came.how === 'beside') this.look.push({ noteId: came.id, why: 'beside' });
    if (came.how === 'renewed' && came.trashedHere) this.look.push({ noteId: came.id, why: 'trashed' });
    if (turned.plain) this.look.push({ noteId: came.id, why: 'plain' });
    if (this.old.cut?.has(n.id)) this.look.push({ noteId: came.id, why: 'cut' });
  }

  private async rest(): Promise<void> {
    const { old, library, report, going } = this;
    const { meta } = old;
    const tasks = old.tasks.map((t) => {
      this.unknown.see('task', t);
      const createdAt = time(t.createdAt);
      return {
        id: t.id,
        record: JSON.stringify(t),
        text: text(t.text),
        noteId: text(t.noteId) || null,
        dueOn: day(t.dueDate),
        doneAt: t.done ? (time(t.doneAt) ?? createdAt ?? this.began) : null,
        createdAt,
        sample: going.leave.samples && isSampleTask(t),
      };
    });
    const pads = list(meta.scratchpads)
      .filter((p) => text(p.id))
      .map((p) => ({ id: text(p.id), title: text(p.title), text: text(p.text), record: JSON.stringify(p) }))
      .filter((p) => p.text.trim() || p.title.trim());
    const searches = (Array.isArray(meta.savedSearches) ? meta.savedSearches : [])
      .map((s: unknown) =>
        typeof s === 'string' ? s : text((s as OldRecord | null)?.query ?? (s as OldRecord | null)?.text),
      )
      .filter(Boolean);
    this.unknown.see('meta', meta);
    // Everything else the old app remembered is kept as it was, except what could hold a key.
    const others = Object.entries(meta).filter(
      ([key, value]) =>
        value !== undefined && (META.has(key) || (!SECRET.test(key) && !SECRET.test(JSON.stringify(value ?? null)))),
    );
    Object.assign(report.old, { tasks: tasks.length, searches: searches.length, pads: pads.length });
    const fresh =
      tasks.some((t) => !library.knowsOld('task', t.id, t.record, true)) ||
      pads.some((p) => !library.knowsOld('scratchpad', p.id, p.record, true)) ||
      searches.some((s) => !library.oldRows('search', s).length);
    if (fresh) await this.copyFirst();
    library.tx(() => {
      for (const t of tasks) if (t.sample) library.keepOld('task', t.id, t.record);
      report.tasks = library.bringTasks(tasks.filter((t) => !t.sample));
      report.searches = library.bringSearches(searches);
      report.pads = library.bringPads(pads);
      for (const [key, value] of others) library.keepOld('meta', key, JSON.stringify(value));
    });
  }
}

/** The numbers of a run that was stopped, added to those of the one that went on. */
function addUp(now: BroughtIn, before: BroughtIn): void {
  for (const k of ['added', 'renewed', 'beside', 'checked', 'differ'] as const) now.notes[k] += before.notes[k];
  now.notes.here = Math.max(0, now.notes.here - before.notes.added - before.notes.renewed - before.notes.beside);
  now.files.added += before.files.added;
  now.comments.added += before.comments.added;
  now.comments.unplaced += before.comments.unplaced;
  for (const k of ['versions', 'notebooks', 'spaces', 'tasks', 'searches', 'pads'] as const) now[k] += before[k];
}
