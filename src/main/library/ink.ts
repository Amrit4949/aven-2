/* The old records as they were, and what became of them; and the old pen marks, put on the words of the
   notes they were drawn on. Rules of the second part:
     - the old strokes stay in `legacy` as they came, whatever is made of them
     - only marks are added, never a letter; the note as it was before stays in History
     - the time of the note stays: nobody wrote in it
     - a note that was changed here since it came keeps every mark of its own, and gets only pictures */

import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { letters, visible } from '../../shared/legacy/check';
import { OLD_PAGE, type InkResult, type OldInkReport } from '../../shared/old';
import { Lists } from './lists';

export interface OldRow {
  oldId: string;
  newId: string | null;
  record: string;
  broughtAt: number;
  rev: number | null;
}
/** Stands as `rev` with an old record of a note that was behind the one brought before it: its text went into History
    only. The revisions of a note begin at 1. */
const BEHIND = 0;
/** One note whose pen marks wait, or are to be placed again. */
export interface InkCase {
  oldId: string;
  noteId: string;
  title: string;
  rev: number;
  /** The old records, word for word. */
  ink: string;
  note: string;
  /** Changed here since it came: its words are not those the pen was used on. */
  touched: boolean;
  /** The note without the marks; null if it was changed here. */
  doc: NoteDoc | null;
  /** The older text `doc` was taken from, if marks had been placed on the note already. */
  before: number | null;
  done: boolean;
}

export class OldInk extends Lists {
  /** What is known of one old record: the first time it came, and each later time, the newest last. */
  oldRows(kind: string, oldId: string): OldRow[] {
    // One stretch of the key, so that not every old record is read; "A" is the sign after "@".
    const rows = this.all<OldRow>(
      'SELECT oldId, newId, record, broughtAt, rev FROM legacy WHERE kind = ? AND oldId >= ? AND oldId < ?',
      kind,
      oldId,
      `${oldId}A`,
    ).filter((r) => r.oldId === oldId || r.oldId.startsWith(`${oldId}@`));
    const stamp = (r: OldRow) => (r.oldId === oldId ? -1 : Number(r.oldId.slice(oldId.length + 1)));
    return rows.sort((a, b) => a.broughtAt - b.broughtAt || stamp(a) - stamp(b));
  }

  /** The records the notes here were made from, the newest last. */
  protected cameFrom(oldId: string): OldRow[] {
    return this.oldRows('note', oldId).filter((r) => r.newId !== null && r.rev !== BEHIND);
  }
  /** Keeps the record of a note that is behind the one here. */
  protected keepBehind(oldId: string, record: string, noteId: string): void {
    this.keepOld('note', oldId, record, noteId, BEHIND);
  }

  /** Keeps an old record as it was. The first stands under its id, a later one under `id@time`. */
  keepOld(kind: string, oldId: string, record: string, newId: string | null = null, rev: number | null = null): void {
    this.tx(() => {
      const rows = this.oldRows(kind, oldId);
      const same = rows.find((r) => r.record === record);
      if (same) {
        // Known and not brought until now: only what became of it is written in.
        if (newId)
          this.run('UPDATE legacy SET newId = ?, rev = ? WHERE kind = ? AND oldId = ?', newId, rev, kind, same.oldId);
        return;
      }
      let at = this.now();
      while (rows.some((r) => r.oldId === `${oldId}@${at}`)) at += 1;
      this.run(
        'INSERT INTO legacy (kind, oldId, newId, record, broughtAt, rev) VALUES (?, ?, ?, ?, ?, ?)',
        kind,
        rows.length ? `${oldId}@${at}` : oldId,
        newId,
        record,
        this.now(),
        rev,
      );
    });
  }

  /** Old id to new id, for everything that came. */
  broughtFiles(): Map<string, string> {
    const rows = this.all<{ oldId: string; newId: string }>(
      "SELECT oldId, newId FROM legacy WHERE kind = 'file' AND newId IS NOT NULL ORDER BY broughtAt, oldId",
    );
    return new Map(rows.map((r) => [r.oldId.split('@')[0] as string, r.newId]));
  }

  /** Whether this very record came already, and became a note or was left out on purpose. */
  knowsOld(kind: string, oldId: string, record: string, leftOutToo: boolean): boolean {
    return this.oldRows(kind, oldId).some((r) => r.record === record && (leftOutToo || r.newId !== null));
  }

  /** Nobody wrote in the note, only this program did: it still counts as not touched here. Called right after
      a change that raised `rev` by one. */
  protected stillUntouched(noteId: string, rev: number): void {
    this.run(
      "UPDATE legacy SET rev = ? WHERE kind IN ('note', 'pageInk') AND newId = ? AND rev = ?",
      rev + 1,
      noteId,
      rev,
    );
  }

  // ---- pen marks --------------------------------------------------------------------------------

  /** Old ids of the notes whose marks wait to be placed; or, with `again`, of all that may be placed. */
  waitingInk(again: boolean): string[] {
    const rows = this.all<{ oldId: string }>(
      "SELECT oldId FROM legacy WHERE kind = 'pageInk' ORDER BY broughtAt, oldId",
    );
    return [...new Set(rows.map((r) => r.oldId.split('@')[0] as string))].filter((id) => {
      const s = this.inkState(id);
      return s !== null && (!s.done || (again && !s.touched));
    });
  }
  /** Whether the note of these marks is here, was changed here since it came, and has its marks already. */
  private inkState(oldId: string) {
    const inks = this.oldRows('pageInk', oldId);
    const ink = inks.at(-1);
    const old = this.cameFrom(oldId).at(-1);
    const now = old && this.one<{ rev: number }>('SELECT rev FROM notes WHERE id = ?', old.newId);
    if (!ink || !old?.newId || !now) return null;
    const from = old.rev ?? 0;
    const here = inks.findLast((r) => r.newId === old.newId && (r.rev ?? -1) >= from);
    return { ink, old, noteId: old.newId, touched: now.rev !== from, here: Boolean(here), done: here === ink };
  }
  noteOfInk(oldId: string): string | null {
    return this.inkState(oldId)?.noteId ?? null;
  }
  oldInk(): OldInkReport {
    const there = this.settings().oldInk as OldInkReport | undefined;
    return there && typeof there.notes === 'object' ? there : { at: 0, notes: {} };
  }

  /** One note with pen marks as it stands now, or null if the note is not here. */
  inkCase(oldId: string): InkCase | null {
    const state = this.inkState(oldId);
    if (!state) return null;
    const { ink, old, touched, here, done } = state;
    const note = this.readNote(state.noteId);
    let doc: NoteDoc | null = note.doc;
    let before: number | null = null;
    if (here && !touched) {
      // Marks were placed already. They are placed anew on the note as it was before.
      before = this.oldInk().notes[oldId]?.before ?? null;
      if (before) {
        const was = this.one('SELECT 1 FROM versions WHERE noteId = ? AND at = ?', note.id, before);
        doc = was ? this.withFiles(this.readVersion(note.id, before)) : null;
        // Whatever does not hold the same words is not the same note.
        if (doc && !sameButMarks(doc, note.doc)) doc = null;
      }
    }
    return {
      oldId,
      noteId: note.id,
      title: note.title,
      rev: note.rev,
      ink: ink.record,
      note: old.record,
      touched: touched || !doc,
      doc: touched ? null : doc,
      before: touched || !doc ? null : before,
      done,
    };
  }
  /** An older text with the pictures that came after it. */
  private withFiles(doc: NoteDoc): NoteDoc {
    const files = this.broughtFiles();
    const visit = (n: DocNode): DocNode => {
      const id = files.get(String(n.attrs?.id ?? ''));
      return {
        ...n,
        ...(id && ['picture', 'recording', 'video', 'attachment'].includes(n.type)
          ? { attrs: { ...n.attrs, id } }
          : {}),
        ...(n.content ? { content: n.content.map(visit) } : {}),
      };
    };
    return visit(doc) as NoteDoc;
  }
  /** How big the pictures of a note are, or were, by the id that stands in the note. */
  pictureSizes(doc: NoteDoc): Record<string, { width: number; height: number }> {
    const out: Record<string, { width: number; height: number }> = {};
    const see = (n: DocNode): void => {
      const id = n.type === 'picture' && typeof n.attrs?.id === 'string' ? n.attrs.id : null;
      if (id && !out[id]) {
        const record = this.oldRows('file', id.toLowerCase()).at(-1)?.record;
        const size =
          this.one<{ width: number | null; height: number | null }>(
            'SELECT width, height FROM files WHERE id = ?',
            id,
          ) ?? (JSON.parse(record ?? '{}') as { width?: unknown; height?: unknown });
        const [width, height] = [Number(size.width), Number(size.height)];
        if (width > 0 && height > 0) out[id] = { width, height };
      }
      (n.content ?? []).forEach(see);
    };
    see(doc);
    return out;
  }

  /** Writes what became of the pen marks of one note. `doc` is the note with its marks or with the pictures of
      the old page, or null if nothing is to be written into it. Answers false, and writes nothing, if the
      note was changed meanwhile. */
  bringInk(from: InkCase, doc: NoteDoc | null, result: Omit<InkResult, 'noteId' | 'before'>): boolean {
    const { oldId, noteId } = from;
    return this.tx(() => {
      const now = this.readNote(noteId);
      if (now.rev !== from.rev) return false;
      const report = this.oldInk();
      let { before } = from;
      let { rev } = now;
      const was = JSON.stringify(now.doc);
      const next = JSON.stringify(doc ?? now.doc);
      if (next !== was) {
        if (!sameButMarks(now.doc, doc!)) throw new Error('Pen marks may not change the words of a note');
        const at = this.keepAt(noteId, now.updatedAt, now.title, was, 'before the old pen marks');
        // The first time it is the note without any marks: every later time starts from there.
        before ??= at;
        this.run('UPDATE notes SET doc = ?, rev = rev + 1 WHERE id = ?', next, noteId);
        if (!from.touched) this.stillUntouched(noteId, rev);
        rev += 1;
        this.index(noteId, doc!, now.title);
      }
      this.keepOld('pageInk', oldId, from.ink, noteId, rev);
      this.saveSetting('oldInk', {
        at: this.now(),
        notes: { ...report.notes, [oldId]: { ...result, noteId, before } },
      } satisfies OldInkReport);
      return true;
    });
  }
  /** Keeps a version at this time, or a moment later if another text has that time already. */
  protected keepAt(noteId: string, from: number, title: string, doc: string, why: string): number {
    const there = (t: number) =>
      this.one<{ title: string }>('SELECT title FROM versions WHERE noteId = ? AND at = ?', noteId, t);
    let at = from;
    // Two texts of one moment are both kept, a millisecond apart.
    for (let t = there(at); t; t = there(at)) {
      if (t.title === title && JSON.stringify(this.readVersion(noteId, at)) === doc) break;
      at += 1;
    }
    this.keepVersion(noteId, at, title, doc, why);
    return at;
  }
}

const isOldPage = (n: DocNode) => n.type === 'details' && n.attrs?.bid === OLD_PAGE;
/** The same note but for marks and for the pictures of the old page. */
function sameButMarks(a: NoteDoc, b: NoteDoc): boolean {
  const words = (d: NoteDoc) => {
    const content = d.content.filter((n) => !isOldPage(n));
    const kinds: string[] = [];
    const see = (n: DocNode): void => {
      if (n.type !== 'text') kinds.push(n.type);
      (n.content ?? []).forEach(see);
    };
    content.forEach(see);
    return `${letters(visible({ type: 'doc', content }))} ${kinds.join()}`;
  };
  return words(a) === words(b);
}
