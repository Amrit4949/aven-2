/* Putting notes in order: tags on many at once, renamed and taken off, and a second copy of a note.
   Rules of this part:
     - none of it changes the words of a note, its time, its revision or its old records
     - each change answers exactly what it did, so that exactly that can be taken back */

import { randomUUID } from 'node:crypto';
import { shortId, WITH_ID } from '../../shared/doc/ids';
import type { DocMark, DocNode, NoteDoc } from '../../shared/doc/types';
import { tagName } from '../../shared/text/tagName';
import { OldInk } from './ink';

/** What a change of tags did: links taken off and put on, and tags that went or were made. */
export interface TagChange {
  off: [noteId: string, tag: string][];
  on: [noteId: string, tag: string][];
  gone: { path: string; position: number }[];
  made: { path: string; position: number }[];
  /** How many notes outside the trash it touched. */
  notes: number;
}

/** Setting: what became of tags that were renamed (their new name) or deleted (null) here. */
const WENT = 'tagsWent';
type Went = Record<string, string | null>;

const nothing = (): TagChange => ({ off: [], on: [], gone: [], made: [], notes: 0 });
const key = ([note, tag]: [string, string]) => `${note}\n${tag}`;

export class Order extends OldInk {
  /** Puts one tag on many notes. */
  tagNotes(ids: string[], tag: string): TagChange {
    const name = tagName(tag);
    if (!name) return nothing();
    return this.tx(() => {
      const change = nothing();
      change.on = ids
        .filter((id) => this.has(id) && !this.one('SELECT 1 FROM note_tags WHERE noteId = ? AND tag = ?', id, name))
        .map((id) => [id, name]);
      if (!change.on.length) return change;
      if (!this.one('SELECT 1 FROM tags WHERE path = ?', name)) change.made = [{ path: name, position: 0 }];
      return this.applyTags(change);
    });
  }

  /** Renames a tag and every tag inside it. If the new name is there already, the two become one. */
  renameTag(from: string, to: string): TagChange {
    const name = tagName(to);
    if (!name || name === from) return nothing();
    return this.tx(() => {
      // Compared letter by letter: LIKE would take "a" and "A", and "_", for the same.
      const inside = `${from}/`;
      const these = 'path = ? OR substr(path, 1, length(?)) = ?';
      const change = nothing();
      change.gone = this.all(`SELECT path, position FROM tags WHERE ${these}`, from, inside, inside);
      change.off = this.all<{ noteId: string; tag: string }>(
        `SELECT noteId, tag FROM note_tags WHERE ${these.replaceAll('path', 'tag')}`,
        from,
        inside,
        inside,
      ).map((l) => [l.noteId, l.tag]);
      const renamed = (old: string) => name + old.slice(from.length);
      const taken = new Set(change.off.map(key));
      const on = new Map<string, [string, string]>();
      for (const [note, tag] of change.off) {
        const next: [string, string] = [note, renamed(tag)];
        const there = this.one('SELECT 1 FROM note_tags WHERE noteId = ? AND tag = ?', ...next);
        if (!there || taken.has(key(next))) on.set(key(next), next);
      }
      change.on = [...on.values()];
      const left = new Set(change.gone.map((t) => t.path));
      change.made = change.gone
        .map((t) => ({ path: renamed(t.path), position: t.position }))
        .filter((t) => left.has(t.path) || !this.one('SELECT 1 FROM tags WHERE path = ?', t.path));
      this.remember(change.gone.map((t) => [t.path, renamed(t.path)]));
      return this.applyTags(change);
    });
  }

  /** Takes a tag off every note and out of the sidebar. Tags inside it stay as they are. */
  removeTagEverywhere(path: string): TagChange {
    return this.tx(() => {
      const change = nothing();
      change.gone = this.all('SELECT path, position FROM tags WHERE path = ?', path);
      change.off = this.all<{ noteId: string }>('SELECT noteId FROM note_tags WHERE tag = ?', path).map((l) => [
        l.noteId,
        path,
      ]);
      this.remember(change.gone.map((t) => [t.path, null]));
      return this.applyTags(change);
    });
  }

  /** Takes a change of tags back. */
  undoTags(change: TagChange): void {
    this.tx(() => {
      for (const [note, tag] of change.on) this.run('DELETE FROM note_tags WHERE noteId = ? AND tag = ?', note, tag);
      // A tag that was made and has been put on another note since stays.
      for (const { path } of change.made)
        this.run('DELETE FROM tags WHERE path = ? AND NOT EXISTS (SELECT 1 FROM note_tags WHERE tag = ?)', path, path);
      for (const { path, position } of change.gone)
        this.run(
          'INSERT INTO tags (path, position) VALUES (?, ?) ON CONFLICT (path) DO UPDATE SET position = excluded.position',
          path,
          position,
        );
      for (const [note, tag] of change.off) {
        this.run('INSERT OR IGNORE INTO tags (path) VALUES (?)', tag);
        this.run('INSERT OR IGNORE INTO note_tags (noteId, tag) VALUES (?, ?)', note, tag);
      }
      this.remember(change.gone.map((t) => [t.path]));
      this.retag([...change.on, ...change.off].map(([note]) => note));
    });
  }

  private went(): Went {
    const row = this.one<{ value: string }>('SELECT value FROM settings WHERE key = ?', WENT);
    return row ? (JSON.parse(row.value) as Went) : {};
  }
  /** Writes down where tags went. One without a new name is here again, and is forgotten. */
  private remember(tags: [path: string, to?: string | null][]): void {
    if (!tags.length) return;
    const went = new Map(Object.entries(this.went()));
    for (const [path, to] of tags)
      if (to === undefined) went.delete(path);
      else went.set(path, to);
    this.saveSetting(WENT, Object.fromEntries(went));
  }
  /** What a tag of an old record is called here now; null if it was deleted here. A tag that is here, also one
      made again by hand, is that tag. One inside a renamed tag goes with it, as it would have then. */
  protected tagNow(tag: string): string | null {
    const went = new Map(Object.entries(this.went()));
    const here = (path: string) => Boolean(this.one('SELECT 1 FROM tags WHERE path = ?', path));
    let now = tag;
    // Each step uses up one entry, so that a circle of names comes to an end.
    while (!here(now)) {
      const parts = now.split('/');
      const paths = parts.map((_, i) => parts.slice(0, parts.length - i).join('/'));
      const from = paths.find((p) => went.has(p) && (p === now || (went.get(p) !== null && !here(p))));
      if (from === undefined) return now;
      const to = went.get(from) ?? null;
      if (to === null) return null;
      went.delete(from);
      now = to + now.slice(from.length);
    }
    return now;
  }

  private applyTags(change: TagChange): TagChange {
    for (const [note, tag] of change.off) this.run('DELETE FROM note_tags WHERE noteId = ? AND tag = ?', note, tag);
    for (const { path } of change.gone) this.run('DELETE FROM tags WHERE path = ?', path);
    for (const { path, position } of change.made)
      this.run('INSERT OR IGNORE INTO tags (path, position) VALUES (?, ?)', path, position);
    for (const [note, tag] of change.on)
      this.run('INSERT OR IGNORE INTO note_tags (noteId, tag) VALUES (?, ?)', note, tag);
    const touched = this.retag([...change.on, ...change.off].map(([note]) => note));
    change.notes = touched.filter((id) =>
      this.one('SELECT 1 FROM notes WHERE id = ? AND trashedAt IS NULL', id),
    ).length;
    return change;
  }

  /** Makes the search know the tags of these notes. Nothing else of a note is read or written, and the
      search's rows are gone through once, not once for each note. */
  private retag(ids: string[]): string[] {
    const want = new Set(ids);
    if (want.size) {
      for (const row of this.all<{ rowid: number; noteId: string }>('SELECT rowid, noteId FROM find'))
        if (want.has(row.noteId))
          this.run('UPDATE find SET extra = ? WHERE rowid = ?', this.extraWords(row.noteId), row.rowid);
      for (const id of want) this.changed('note', id);
    }
    this.changed('places');
    return [...want];
  }

  // ---- a second copy ---------------------------------------------------------------------------

  /** The same words, tags, look, pictures and comments under "(copy)". The copy has ids of its own for its
      blocks and comments; the pictures are the same files. The first note is only read. */
  duplicate(noteId: string): string {
    return this.tx(() => {
      const from = this.readNote(noteId);
      const id = randomUUID();
      const comments = this.all<{ id: string; quote: string; text: string; createdAt: number; doneAt: number | null }>(
        'SELECT id, quote, text, createdAt, doneAt FROM comments WHERE noteId = ?',
        noteId,
      );
      const comment = new Map(comments.map((c) => [c.id, randomUUID()]));
      const name = from.title.trim() || from.firstLine.trim().slice(0, 80) || 'Untitled';
      this.createNote({
        id,
        notebookId: from.notebookId,
        title: `${name} (copy)`,
        doc: copied(from.doc, noteId, id, comment),
        kind: from.kind,
        source: from.source ?? undefined,
        page: from.page,
        tags: from.tags,
      });
      for (const c of comments)
        this.run(
          'INSERT INTO comments (id, noteId, quote, text, createdAt, doneAt) VALUES (?, ?, ?, ?, ?, ?)',
          comment.get(c.id) as string,
          id,
          c.quote,
          c.text,
          c.createdAt,
          c.doneAt,
        );
      return id;
    });
  }
}

/** A note's content for its copy: new block ids, the copy's comment ids, and links into itself turned round. */
function copied(doc: NoteDoc, from: string, to: string, comment: Map<string, string>): NoteDoc {
  const bids = new Map<string, string>();
  const fresh = (n: DocNode): DocNode => {
    const next: DocNode = n.content ? { ...n, content: n.content.map(fresh) } : { ...n };
    if (WITH_ID.includes(n.type)) {
      const bid = shortId();
      if (typeof n.attrs?.bid === 'string') bids.set(n.attrs.bid, bid);
      next.attrs = { ...n.attrs, bid };
    }
    const own = (m: DocMark): DocMark => {
      const id = m.type === 'comment' ? comment.get(String(m.attrs?.id)) : undefined;
      return id ? { ...m, attrs: { ...m.attrs, id } } : m;
    };
    if (n.marks) next.marks = n.marks.map(own);
    return next;
  };
  const turned = (n: DocNode): DocNode => {
    const next: DocNode = n.content ? { ...n, content: n.content.map(turned) } : n;
    if (n.type !== 'noteLink' || n.attrs?.id !== from) return next;
    const anchor = typeof n.attrs.anchor === 'string' ? (bids.get(n.attrs.anchor) ?? n.attrs.anchor) : n.attrs.anchor;
    return { ...next, attrs: { ...n.attrs, id: to, anchor } };
  };
  return turned(fresh(doc)) as NoteDoc;
}
