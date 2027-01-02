/* Pictures and files that come into a note: the row of a file that was written beside the database, and the
   places of a note that wait for one while the note is not in the window. */

import type { DocNode, NoteDoc } from '../../shared/doc/types';
import type { Row } from './base';
import { Comments } from './comments';
import type { FileInfo, NewFile, NewNote, PageLook } from './notes';

export interface FileFacts {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** How long a recording is, where that is known. */
  seconds?: number;
}

/** A web picture that was got: the file it is kept in. `px` null: shown at its own width. */
export interface GotPicture {
  src: string;
  id: string;
}

export class Attach extends Comments {
  /** A file that is at its place already (`filePath`), written there without stopping the app. The same
      bytes are kept once, under what they were first called. */
  keepFile(id: string, size: number, info: NewFile): FileInfo {
    return this.tx(() => {
      this.run(
        'INSERT OR IGNORE INTO files (id, kind, name, mime, size, width, height, seconds, data, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id,
        info.kind,
        info.name ?? '',
        info.mime,
        size,
        info.width ?? null,
        info.height ?? null,
        info.seconds ?? null,
        info.data ? JSON.stringify(info.data) : null,
        this.now(),
      );
      return this.one<Row>(
        'SELECT id, kind, name, mime, size, width, height FROM files WHERE id = ?',
        id,
      ) as unknown as FileInfo;
    });
  }

  // ---- files brought in --------------------------------------------------------------------------

  /** What was brought in from files before, by its mark, and the note it became: each such note says it in its
      `source`. */
  broughtKeys(): Map<string, string> {
    const rows = this.all<{ id: string; source: string }>("SELECT id, source FROM notes WHERE source LIKE '%file:%'");
    return new Map(
      rows.flatMap((r) => {
        const key = /(?:^| )file:([0-9a-f]{32})$/.exec(r.source)?.[1];
        return key ? [[key, r.id] as const] : [];
      }),
    );
  }

  /** Whether a note says this address is where it was found. */
  hasSource(url: string): boolean {
    return Boolean(this.one('SELECT 1 FROM notes WHERE source = ? AND trashedAt IS NULL', url));
  }

  /** A note of a file that is brought in. It is new, and nothing here changes. It is not waited for until it lies on
      the disk: all of it is still in its file, and the end of the run waits for everything before it. */
  takeIn(note: NewNote): void {
    this.lightTx(() => this.createNote(note));
  }

  /** `keepFile` for a file that comes with files being brought in: not waited for until it lies on the disk, as its
      note is not. */
  keepBrought(id: string, size: number, info: NewFile): FileInfo {
    return this.lightTx(() => this.keepFile(id, size, info));
  }

  /** The names and sizes of files a note shows as chips. */
  filesInfo(ids: string[]): FileFacts[] {
    const found = ids.map((id) => this.one<Row>('SELECT id, name, mime, size, seconds FROM files WHERE id = ?', id));
    return found
      .filter((row) => row !== undefined)
      .map(({ seconds, ...row }) => (seconds === null ? row : { ...row, seconds })) as unknown as FileFacts[];
  }

  /** What a video says of itself, as the window read it from the file: kept beside the file, once, and never written
      over. AI apps are told the length from it. Of a picture or a recording nothing is written: these know their own. */
  setVideoFacts(id: string, facts: { seconds: number; width: number; height: number }): void {
    const sound = (n: unknown, most: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= most;
    const { seconds, width, height } = facts ?? {};
    if (!/^[0-9a-f]{32}$/.test(id) || !sound(seconds, 1e7) || !sound(width, 1e5) || !sound(height, 1e5)) return;
    this.tx(() => {
      const done = this.run(
        "UPDATE files SET seconds = ?, width = ?, height = ? WHERE id = ? AND seconds IS NULL AND kind = 'document'",
        seconds,
        Math.round(width),
        Math.round(height),
        id,
      );
      if (!done.changes) return;
      for (const { noteId } of this.all<{ noteId: string }>('SELECT noteId FROM note_files WHERE fileId = ?', id))
        this.changed('note', noteId);
      this.changed('places');
    });
  }

  /** The strokes an old drawing was made of, kept beside its picture; null for any other file. */
  drawingOf(id: string): { strokes?: unknown; width?: unknown; height?: unknown } | null {
    const row = this.one<{ data: string | null }>('SELECT data FROM files WHERE id = ?', id);
    const data = row?.data ? (JSON.parse(row.data) as { strokes?: unknown }) : null;
    return data && Array.isArray(data.strokes) && data.strokes.length ? data : null;
  }

  /** Puts got web pictures into their places in a note that is not open in the window. The address stays with
      each. A note in the trash is left as it is. Answers how many places were filled. */
  putPictures(noteId: string, got: GotPicture[]): number {
    const bySrc = new Map(got.map((g) => [g.src, g.id]));
    return this.tx(() => {
      const note = this.readNote(noteId);
      if (note.trashedAt !== null) return 0;
      let filled = 0;
      const visit = (n: DocNode): DocNode => {
        const id = n.type === 'picture' && !n.attrs?.id ? bySrc.get(String(n.attrs?.src ?? '')) : undefined;
        if (id) filled += 1;
        return {
          ...n,
          ...(id ? { attrs: { ...n.attrs, id } } : {}),
          ...(n.content ? { content: n.content.map(visit) } : {}),
        };
      };
      const doc = visit(note.doc) as NoteDoc;
      if (filled) this.saveNote(noteId, { doc }, note.rev);
      return filled;
    });
  }

  /** Blocks put at the end of a note that was left before they were ready, so that they are not lost. A new
      note that was never written is made. */
  appendBlocks(noteId: string, notebookId: string, blocks: DocNode[], page?: PageLook): void {
    this.tx(() => {
      if (!this.one('SELECT 1 FROM notes WHERE id = ?', noteId)) {
        this.createNote({ id: noteId, notebookId, doc: { type: 'doc', content: blocks }, page });
        return;
      }
      const note = this.readNote(noteId);
      const content = [...note.doc.content];
      const last = content.at(-1);
      if (last?.type === 'paragraph' && !last.content) content.pop();
      this.saveNote(noteId, { doc: { ...note.doc, content: [...content, ...blocks] } }, note.rev);
    });
  }
}
