/* Notes out as Markdown, with their pictures, recordings and files beside them: the writer and the names of the Drive
   copy, into a folder that was chosen. All that is written is new: a note, a notebook or all notes each get a folder
   or a file of their own name that was not there, so that nothing there is ever written over or added to. */

import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { NoteDoc } from '../../shared/doc/types';
import type { ExportWhat } from '../../shared/export';
import { isProgram } from '../../shared/files';
import { writeMarkdown } from '../../shared/markdown/write';
import { dayOf } from '../../shared/text/days';
import { headingsBehind } from '../drive/anchors';
import { folderName, freeName, nameKey, noteName, roomIn } from '../drive/names';
import type { ExactNote, Library } from '../library/library';
import { called, NOT_FINISHED, writeNew } from './newFile';

export interface MarkdownJob {
  library: Library;
  /** The folder that was chosen. */
  folder: string;
  what: ExportWhat;
  stopped: () => boolean;
  tell: (done: number, total: number) => void;
  now?: number;
}
export interface MarkdownDone {
  /** The new file (of one note) or folder, in the chosen folder. */
  name: string;
  notes: number;
  missing: number;
}
/** Stopped half-way: what was written stays. */
export class Stopped extends Error {
  constructor(readonly wrote: string | null) {
    super('Stopped');
  }
}
/** The chosen folder is too deep for the names that go into it. */
export class TooDeep extends Error {}
/** A name of a note has room for so many letters at least. */
const LEAST_NAME = 8;

const taken = (e: unknown) => (e as { code?: unknown }).code === 'EEXIST';
const gone = (e: unknown) => (e as { code?: unknown }).code === 'ENOENT';

/** A folder that was not there, under this name or with a number. */
export async function newFolder(parent: string, wanted: string): Promise<string> {
  for (let n = 1; n < 1000; n += 1) {
    const name = n === 1 ? wanted : `${wanted} (${n})`;
    try {
      await mkdir(path.join(parent, name));
      return name;
    } catch (e) {
      if (!taken(e)) throw e;
    }
  }
  throw new Error('No name is free');
}

/** A name that nothing in the folder has, for the finished export. */
export async function freeFolder(folder: string, wanted: string): Promise<string> {
  for (let n = 1; n < 1000; n += 1) {
    const name = n === 1 ? wanted : `${wanted} (${n})`;
    const there = await stat(path.join(folder, name)).catch(() => null);
    if (!there) return name;
  }
  throw new Error('No name is free');
}

const breathe = () =>
  new Promise<void>((done) => {
    setImmediate(done);
  });

/** Where one note goes. `rel` is its folder below the chosen one, `files` the folder of its pictures beside it. */
interface Place {
  id: string;
  rel: string;
  stem: string;
  files: string;
}

class Markdown {
  private missing = 0;
  private readonly places = new Map<string, Place>();
  /** By folder of files: what was written there, by the id of the file, and the names taken in it. */
  private readonly written = new Map<string, Map<string, string | null>>();
  private readonly names = new Map<string, Set<string>>();
  private readonly made = new Set<string>();
  private readonly room;
  /** What the folder made for them is called once all of it is written. */
  private wanted = '';

  constructor(private readonly job: MarkdownJob) {
    const room = roomIn(job.folder);
    if (!room) throw new TooDeep();
    this.room = room;
  }

  async run(): Promise<MarkdownDone> {
    const { job } = this;
    const { what } = job;
    const ids =
      'note' in what
        ? [what.note]
        : job.library.listIds('notebook' in what ? { notebookId: what.notebook } : {}, 'title');
    const top = await this.lay(ids, what);
    let done = 0;
    job.tell(done, ids.length);
    let first = '';
    for (const id of ids) {
      if (job.stopped()) throw new Stopped(top || first || null);
      const exact = job.library.exactNote(id);
      const place = this.places.get(id);
      if (exact && place) {
        const name = await this.note(exact, place);
        first ||= name;
      }
      done += 1;
      job.tell(done, ids.length);
      await breathe();
    }
    if (!top) return { name: first, notes: done, missing: this.missing };
    const name = await freeFolder(job.folder, this.wanted);
    await called(path.join(job.folder, top), path.join(job.folder, name));
    return { name, notes: done, missing: this.missing };
  }

  private book(exact: ExactNote): string {
    return this.job.library.notebooks().find((b) => b.id === exact.notebook)?.name ?? 'Inbox';
  }

  /** Decides the folder and the name of every note before any is written, so that the links between them lead to
      their files. Answers the folder made for them, or '' for a single note. */
  private async lay(ids: string[], what: ExportWhat): Promise<string> {
    const { folder, library } = this.job;
    let top = '';
    if ('all' in what) this.wanted = `Notes from Aven ${dayOf(this.job.now ?? Date.now())}`;
    else if ('notebook' in what) {
      const name = library.notebooks().find((b) => b.id === what.notebook)?.name ?? 'Inbox';
      this.wanted = folderName(name, this.room.folder);
    }
    // Until all of it is there its name says so: after a power cut half of the notes would look like all of them.
    if (this.wanted) {
      const deepest = `${this.wanted}${NOT_FINISHED}${'all' in what ? `/${'x'.repeat(this.room.folder)}` : ''}`;
      if (this.room.note(deepest) < LEAST_NAME) throw new TooDeep();
      top = await newFolder(folder, `${this.wanted}${NOT_FINISHED}`);
    }
    const books = new Map<string, string>();
    for (const [i, id] of ids.entries()) {
      if (i && i % 20 === 0) await breathe();
      const exact = library.exactNote(id);
      if (!exact) continue;
      let rel = top;
      if ('all' in what) {
        let book = books.get(exact.notebook);
        if (book === undefined) {
          const root = path.join(folder, top);
          book = await newFolder(root, folderName(this.book(exact), this.room.folder));
          books.set(exact.notebook, book);
        }
        rel = `${top}/${book}`;
      }
      const { note } = exact;
      const wanted = noteName(
        { title: note.title, firstLine: note.text.split('\n')[0] ?? '', createdAt: note.createdAt },
        this.room.note(rel || '.'),
      );
      const names = await this.namesIn(rel);
      const free = freeName(wanted, (_key, name) => names.has(nameKey(`${name}.md`)) || names.has(nameKey(name)));
      names.add(nameKey(`${free}.md`));
      // One note has its pictures in a folder of its own name; a notebook keeps them together in "files".
      const files = 'note' in what ? `${free} files` : 'files';
      this.places.set(id, { id, rel, stem: free, files });
    }
    return top;
  }

  private async namesIn(rel: string): Promise<Set<string>> {
    let names = this.names.get(rel);
    if (!names) {
      const there = await readdir(path.join(this.job.folder, rel)).catch(() => []);
      names = new Set(there.map(nameKey));
      this.names.set(rel, names);
    }
    return names;
  }

  /** The folder of pictures of a place, made when the first file goes into it. Its name may get a number. */
  private async filesFolder(place: Place): Promise<string> {
    const key = `${place.rel}/${place.files}`;
    if (!this.made.has(key)) {
      const name = await newFolder(path.join(this.job.folder, place.rel), place.files);
      place.files = name;
      this.made.add(`${place.rel}/${name}`);
    }
    return `${place.rel ? `${place.rel}/` : ''}${place.files}`;
  }

  /** Copies the pictures and files of a note beside it. Answers where each lies, seen from the note. */
  private async files(exact: ExactNote, place: Place): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (const row of exact.files) {
      const id = String(row.id);
      const from = this.job.library.fileOf(id)?.path;
      if (!from) continue;
      const rel = await this.filesFolder(place);
      let written = this.written.get(rel);
      if (!written) this.written.set(rel, (written = new Map()));
      let name = written.get(id);
      if (name === undefined) {
        name = await this.copy(from, rel, String(row.name));
        written.set(id, name);
        if (name === null) this.missing += 1;
      }
      if (name !== null) out.set(id, `${place.files}/${name}`);
    }
    return out;
  }

  private async copy(from: string, rel: string, original: string): Promise<string | null> {
    let ext = path.extname(from);
    // A document keeps the ending it came with, so that it opens on a phone. A program never does.
    const own = path.extname(original).toLowerCase();
    if (ext === '.bin' && /^\.[0-9a-z]{1,8}$/.test(own) && !isProgram(original)) ext = own;
    const stem = original.slice(0, original.length - path.extname(original).length);
    const wanted = noteName({ title: stem, firstLine: 'File', createdAt: 0 }, this.room.note(rel));
    const names = await this.namesIn(rel);
    for (;;) {
      const free = freeName(wanted, (_key, name) => names.has(nameKey(`${name}${ext}`)));
      names.add(nameKey(`${free}${ext}`));
      try {
        await copyFile(from, path.join(this.job.folder, rel, `${free}${ext}`), constants.COPYFILE_EXCL);
        return `${free}${ext}`;
      } catch (e) {
        if (gone(e)) return null; // the library's own file is missing
        if (!taken(e)) throw e;
      }
    }
  }

  private async note(exact: ExactNote, place: Place): Promise<string> {
    const files = await this.files(exact, place);
    const pictures: { name: string; svg: string }[] = [];
    const drawings: string[] = [];
    // Drawings are written as pictures of their own, named after the note.
    const doc = JSON.parse(exact.note.doc) as NoteDoc;
    if (JSON.stringify(doc).includes('"type":"drawing"')) await this.filesFolder(place);
    const names = await this.namesIn(`${place.rel ? `${place.rel}/` : ''}${place.files}`);
    const { title, createdAt, updatedAt } = exact.note;
    const text = writeMarkdown(doc, {
      file: (id) => files.get(id) ?? null,
      note: (id) => {
        const other = this.places.get(id);
        if (!other || id === place.id) return null;
        const to = `${other.rel ? `${other.rel}/` : ''}${other.stem}.md`;
        return path.posix.relative(place.rel || '.', to);
      },
      own: place.id,
      heading: headingsBehind((id) => {
        const other = id === place.id ? exact : this.places.has(id) ? this.job.library.exactNote(id) : null;
        return other && { exact: other, title: other.note.title.trim() || this.places.get(id)!.stem };
      }),
      drawing: (svg, n) => {
        const free = freeName(`${place.stem} drawing ${n}`, (_key, name) => names.has(nameKey(`${name}.svg`)));
        names.add(nameKey(`${free}.svg`));
        pictures.push({ name: free, svg });
        drawings.push(`${place.files}/${free}.svg`);
        return drawings[drawings.length - 1]!;
      },
      comments: exact.comments,
      head: {
        title: title.trim() || place.stem,
        notebook: this.book(exact),
        tags: exact.tags,
        createdAt,
        updatedAt,
      },
    });
    for (const p of pictures)
      await writeNew(path.join(this.job.folder, await this.filesFolder(place)), p.name, '.svg', p.svg);
    return writeNew(path.join(this.job.folder, place.rel), place.stem, '.md', text);
  }
}

export const exportMarkdown = (job: MarkdownJob): Promise<MarkdownDone> => new Markdown(job).run();
