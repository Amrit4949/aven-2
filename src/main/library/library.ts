/* The library, with what is needed to take in the notes of the old Aven. Rules of this part:
     - a note comes in whole or not at all: its text, tags, comments, older texts and its old record
     - an old record is kept exactly as it was, and never written over: a later one stands beside it
     - what was written here is never lost: if both sides changed, both are kept
     - an old library that is behind the one brought before, as its copy in Drive may be, adds what is not here and
       takes nothing back: an older text goes into History only
     - where a note stands, whether it is pinned or in the trash, and its tags are decided here: a note that
       is here already stays where it is, and only tags that are new in its old record are put on it */

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { PAD, type Pad } from '../../shared/pads';
import { AiLog } from './aiLog';
import { INBOX } from './base';
import { bareTag, type NewFile, type NewNote } from './notes';
import { copyAs } from './safety';

export * from './notes';
export type { Listed, SavedSearch } from './lists';
export type { InkCase, OldRow } from './ink';
export type { TagChange } from './order';
export type { LinkChoice, LinkFrom, LinkName } from './links';
export type { NoteComment } from './comments';
export type { NoteTodos } from './todos';
export type { PictureFacts } from './readWords';
export type { BackNote, BackPlaces, CameBack } from './back';
export type { CopiedKind, CopiedRow, ExactNote, OutRow } from './copied';
export type { AiChange, AiEntry, AiUndo } from './aiLog';
export { Refused } from './aiLog';

export interface OldText {
  /** The old record, word for word. */
  record: string;
  note: NewNote & { id: string; title: string; doc: NoteDoc; createdAt: number; updatedAt: number };
  comments: { id: string; quote: string; text: string; createdAt: number }[];
  versions: { at: number; title: string; doc: NoteDoc }[];
}
/** `untrashed`: it came out of the trash of the old Aven since, and lies in the trash here. `older`: another text than
    the one here, and an older one: it went into History only. */
export type Came = {
  how: 'added' | 'renewed' | 'beside' | 'here';
  id: string;
  trashedHere: boolean;
  untrashed?: boolean;
  older?: boolean;
};
/** How two records of one old note stand to each other. */
export interface Compare {
  sameWords: (a: string, b: string) => boolean;
  /** Whether `record` is behind `last`, the one the note here was made from. */
  behind: (record: string, last: string) => boolean;
}
export interface OldPlace {
  id: string;
  name: string;
  record: string;
  createdAt: number | null;
}
export interface OldTaskRow {
  id: string;
  record: string;
  text: string;
  noteId: string | null;
  dueOn: string | null;
  doneAt: number | null;
  createdAt: number | null;
}
const wasTrashed = (record: string) => Boolean((JSON.parse(record) as { deleted?: unknown }).deleted);
/** The tags an old record names. */
function tagsIn(record: string): string[] {
  const { tags } = JSON.parse(record) as { tags?: unknown };
  return Array.isArray(tags) ? tags.filter((t) => typeof t === 'string').map(bareTag) : [];
}
const tagged = (from: OldText, tags: string[], notebookId = from.note.notebookId): OldText => ({
  ...from,
  note: { ...from.note, tags, ...(notebookId === undefined ? {} : { notebookId }) },
});

export class Library extends AiLog {
  /** A picture, recording or document of the old app, with its record. `file` is null when it is missing. */
  bringFile(oldId: string, record: string, file: { bytes: Uint8Array; info: NewFile } | null): string | null {
    return this.tx(() => {
      const id = file ? this.addFile(file.bytes, file.info).id : null;
      this.keepOld('file', oldId, record, id);
      return id;
    });
  }

  /** Puts a picture that was missing into its place, wherever a note waits for it. The words stay, and so
      does the time of the note. */
  placeFile(oldId: string, newId: string): number {
    const visit = (n: DocNode): DocNode => {
      const own = n.attrs?.id === oldId && ['picture', 'recording', 'video', 'attachment'].includes(n.type);
      return {
        ...n,
        ...(own ? { attrs: { ...n.attrs, id: newId } } : {}),
        ...(n.content ? { content: n.content.map(visit) } : {}),
      };
    };
    return this.tx(() => {
      const waiting = this.all<{ noteId: string }>('SELECT noteId FROM note_files WHERE fileId = ?', oldId);
      for (const { noteId } of waiting) {
        const note = this.readNote(noteId);
        const doc = visit(note.doc) as NoteDoc;
        this.run('UPDATE notes SET doc = ?, rev = rev + 1 WHERE id = ?', JSON.stringify(doc), noteId);
        this.stillUntouched(noteId, note.rev);
        this.index(noteId, doc, note.title);
      }
      return waiting.length;
    });
  }
  /** Notes that mention a file which is not in the library, with how many. */
  missingFiles(): { noteId: string; n: number }[] {
    return this.all(
      'SELECT noteId, count(*) AS n FROM note_files LEFT JOIN files ON files.id = fileId WHERE files.id IS NULL GROUP BY noteId ORDER BY noteId',
    );
  }

  /** One note of the old app. */
  bringNote(from: OldText, { sameWords, behind }: Compare): Came {
    const { note, record } = from;
    return this.tx((): Came => {
      const rows = this.cameFrom(note.id);
      const last = rows.at(-1);
      const here = last
        ? this.one<{
            id: string;
            rev: number;
            title: string;
            doc: string;
            updatedAt: number;
            trashedAt: number | null;
            notebookId: string;
          }>('SELECT id, rev, title, doc, updatedAt, trashedAt, notebookId FROM notes WHERE id = ?', last.newId)
        : undefined;
      const came = (how: Came['how'], id: string, rev: number | null): Came => {
        this.keepOld('note', note.id, record, id, rev);
        const trashedHere = how !== 'added' && Boolean(here?.trashedAt);
        const untrashed = trashedHere && last !== undefined && wasTrashed(last.record) && !wasTrashed(record);
        return { how, id, trashedHere, untrashed };
      };
      // Tags that an earlier record had were put on then. If one is gone since, it was taken off here.
      const had = new Set(rows.flatMap((r) => tagsIn(r.record)));
      const fresh = (note.tags ?? [])
        .map(bareTag)
        .filter((t) => t && !had.has(t))
        .flatMap((t) => this.tagNow(t) ?? []);
      if (!last || !here) {
        // An id that is taken belongs to a note that this library does not know to be the same one.
        return came(
          'added',
          this.insertOld(tagged(from, fresh), this.has(note.id) ? randomUUID() : note.id, note.title),
          1,
        );
      }
      if (sameWords(last.record, record)) {
        // Only something beside the words is new: tags, comments and older texts can be added without harm.
        for (const tag of fresh) this.addTag(here.id, tag);
        this.addComments(from, here.id);
        this.addVersions(from, here.id);
        this.changed('note', here.id);
        return came('here', here.id, last.rev);
      }
      if (behind(record, last.record)) {
        this.keepAt(here.id, note.updatedAt, note.title, JSON.stringify(note.doc), 'from the old Aven');
        this.addVersions(from, here.id);
        this.keepBehind(note.id, record, here.id);
        return { how: 'here', id: here.id, trashedHere: Boolean(here.trashedAt), older: true };
      }
      if (last.rev !== here.rev) {
        // Beside it means: in the notebook it stands in now, with the tags it has now.
        const like = tagged(from, [...this.tagsOf(here.id), ...fresh], here.notebookId);
        return came('beside', this.insertOld(like, randomUUID(), `${note.title || 'Untitled'} (from the old Aven)`), 1);
      }
      this.keepVersion(here.id, here.updatedAt, here.title, here.doc, 'before a newer text from the old Aven');
      this.run(
        'UPDATE notes SET title = ?, doc = ?, page = ?, updatedAt = ?, rev = rev + 1 WHERE id = ?',
        note.title,
        JSON.stringify(note.doc),
        JSON.stringify(note.page ?? {}),
        note.updatedAt,
        here.id,
      );
      this.index(here.id, note.doc, note.title);
      for (const tag of fresh) this.addTag(here.id, tag);
      this.addComments(from, here.id);
      this.addVersions(from, here.id);
      return came('renewed', here.id, here.rev + 1);
    });
  }

  private insertOld(from: OldText, id: string, title: string): string {
    // Comments of a second note need ids of their own, on its words as well.
    const own = (old: string) => (id === from.note.id ? old : `${id}:${old}`);
    const visit = (n: DocNode): DocNode => ({
      ...n,
      ...(n.marks
        ? {
            marks: n.marks.map((m) =>
              m.type === 'comment' ? { ...m, attrs: { ...m.attrs, id: own(String(m.attrs?.id)) } } : m,
            ),
          }
        : {}),
      ...(n.content ? { content: n.content.map(visit) } : {}),
    });
    this.createNote({
      ...from.note,
      id,
      title,
      doc: id === from.note.id ? from.note.doc : (visit(from.note.doc) as NoteDoc),
    });
    this.addComments({ ...from, comments: from.comments.map((c) => ({ ...c, id: own(c.id) })) }, id);
    this.addVersions(from, id);
    return id;
  }
  private addComments(from: OldText, noteId: string): void {
    for (const c of from.comments)
      this.run(
        'INSERT OR IGNORE INTO comments (id, noteId, quote, text, createdAt) VALUES (?, ?, ?, ?, ?)',
        c.id,
        noteId,
        c.quote,
        c.text,
        c.createdAt,
      );
  }
  private addVersions(from: OldText, noteId: string): void {
    for (const v of from.versions) this.keepAt(noteId, v.at, v.title, JSON.stringify(v.doc), 'from the old Aven');
  }

  // ---- places, tasks and the rest ---------------------------------------------------------------

  /** Notebooks and spaces, in the order given. Answers which notebook here each old one is. */
  bringPlaces(
    notebooks: OldPlace[],
    spaces: (OldPlace & { notebookIds: string[] })[],
  ): { homes: Map<string, string>; notebooks: number; spaces: number } {
    return this.tx(() => {
      const homes = new Map<string, string>([['nb-inbox', INBOX]]);
      const made = { notebooks: new Set<string>(), spaces: 0 };
      const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
      for (const b of notebooks) {
        const alive = this.notebooks();
        const known = this.oldRows('notebook', b.id).findLast((r) => r.newId)?.newId;
        let id = b.id === 'nb-inbox' ? INBOX : (known ?? alive.find((x) => same(x.name, b.name))?.id);
        if (!id) {
          id = this.one('SELECT 1 FROM notebooks WHERE id = ?', b.id) ? randomUUID() : b.id;
          this.saveNotebook({ id, name: b.name });
          if (b.createdAt) this.run('UPDATE notebooks SET createdAt = ? WHERE id = ?', b.createdAt, id);
          made.notebooks.add(id);
        }
        this.keepOld('notebook', b.id, b.record, id);
        // One that was removed here stays removed: its notes go where notes without a notebook go.
        homes.set(b.id, made.notebooks.has(id) || alive.some((x) => x.id === id) ? id : INBOX);
      }
      const taken = new Set<string>();
      for (const s of spaces) {
        const known = this.oldRows('space', s.id).findLast((r) => r.newId)?.newId;
        let id = known ?? this.spaces().find((x) => same(x.name, s.name))?.id;
        if (!id) {
          id = this.one('SELECT 1 FROM spaces WHERE id = ?', s.id) ? randomUUID() : s.id;
          this.saveSpace({ id, name: s.name });
          made.spaces += 1;
        }
        this.keepOld('space', s.id, s.record, id);
        // A space removed here stays removed, and nothing is put into it.
        if (!this.spaces().some((x) => x.id === id)) continue;
        for (const old of s.notebookIds) {
          const home = homes.get(old);
          // Only a notebook that came just now is put into a space: the others stand where they were put here.
          if (!home || taken.has(home) || !made.notebooks.has(home)) continue;
          taken.add(home);
          this.run('UPDATE notebooks SET spaceId = ? WHERE id = ?', id, home);
        }
      }
      return { homes, notebooks: made.notebooks.size, spaces: made.spaces };
    });
  }

  /** `onlyNew`: from a copy of the old library, which may be behind. A task has no time of its own that would tell. */
  bringTasks(tasks: OldTaskRow[], onlyNew = false): number {
    return this.tx(() => {
      let added = 0;
      for (const t of tasks) {
        const last = this.oldRows('task', t.id).findLast((r) => r.newId);
        if (last && (onlyNew || last.record === t.record)) continue;
        const at = this.now();
        const noteId = t.noteId && this.has(t.noteId) ? t.noteId : null;
        if (last) {
          // Ticked or changed there. If it was touched here too, what stands here stays.
          this.run(
            'UPDATE tasks SET text = ?, noteId = ?, dueOn = ?, doneAt = ?, updatedAt = ? WHERE id = ? AND updatedAt <= ?',
            t.text,
            noteId,
            t.dueOn,
            t.doneAt,
            at,
            last.newId,
            last.broughtAt,
          );
          this.keepOld('task', t.id, t.record, last.newId);
          continue;
        }
        const id = this.one('SELECT 1 FROM tasks WHERE id = ?', t.id) ? randomUUID() : t.id;
        this.run(
          `INSERT INTO tasks (id, noteId, text, dueOn, doneAt, position, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM tasks), ?, ?)`,
          id,
          noteId,
          t.text,
          t.dueOn,
          t.doneAt,
          t.createdAt ?? at,
          at,
        );
        this.keepOld('task', t.id, t.record, id);
        added += 1;
      }
      if (tasks.length) this.changed('tasks');
      return added;
    });
  }

  bringSearches(queries: string[]): number {
    return this.tx(() => {
      let added = 0;
      for (const query of queries) {
        if (this.oldRows('search', query).length) continue;
        if (!this.one('SELECT 1 FROM searches WHERE query = ?', query)) {
          this.run(
            'INSERT INTO searches (id, name, query, position) VALUES (?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM searches))',
            randomUUID(),
            query,
            query,
          );
          added += 1;
        }
        this.keepOld('search', query, JSON.stringify(query));
      }
      if (added) this.changed('places');
      return added;
    });
  }

  /** The scratch pads: what is here stays first, and each old one follows. `onlyNew` as for tasks. */
  bringPads(pads: (Pad & { record: string })[], onlyNew = false): number {
    return this.tx(() => {
      const now = this.settings();
      const there: Pad[] = Array.isArray(now.scratchPads)
        ? [...(now.scratchPads as Pad[])]
        : typeof now.scratchPad === 'string' && now.scratchPad.trim()
          ? [{ id: 'first', title: PAD, text: now.scratchPad }]
          : [];
      let added = 0;
      for (const { record, ...pad } of pads) {
        const last = this.oldRows('scratchpad', pad.id).at(-1);
        if (last && (onlyNew || last.record === record)) continue;
        const mine = there.find((p) => p.id === last?.newId);
        const before = last ? String((JSON.parse(last.record) as { text?: unknown }).text ?? '') : null;
        if (mine && mine.text === before) {
          mine.text = pad.text; // not touched here since
          this.keepOld('scratchpad', pad.id, record, mine.id);
          continue;
        }
        const title = pad.title || PAD;
        const id = there.some((p) => p.id === pad.id) ? randomUUID() : pad.id;
        there.push({ id, title: mine ? `${title} (from the old Aven)` : title, text: pad.text });
        this.keepOld('scratchpad', pad.id, record, id);
        added += 1;
      }
      if (pads.length && there.length) this.saveSetting('scratchPads', there);
      return added;
    });
  }

  /** The window writes all pads at once, and may not know yet of one that came in a moment ago. So a pad
      with words in it is never dropped: only an empty one can be removed. */
  override saveSetting(key: string, value: unknown): void {
    this.tx(() => {
      const there = this.settings().scratchPads;
      if (key !== 'scratchPads' || !Array.isArray(there) || !Array.isArray(value)) return super.saveSetting(key, value);
      const pads = value as Pad[];
      const lost = (there as Pad[]).filter((p) => p.text.trim() && !pads.some((x) => x.id === p.id));
      super.saveSetting(key, [...pads, ...lost]);
    });
  }

  /** A safety copy of its own, which no later copy replaces or thins out. */
  copyBefore(what: string): Promise<string> {
    return copyAs(this.db, path.join(this.backups, `before-${what}-${this.now()}.db`));
  }
}
