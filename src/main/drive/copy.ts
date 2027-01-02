/* Writes what changed into the folder of the Drive copy: one round, one thing after another. `put.ts` puts each file
   there. Nothing in the folder is ever read into a note. In a folder this library wrote to before and does not know
   any more, what Aven wrote then goes to the trash there without a word, but never a note that is newer than the one
   here (`again` in `copied.ts`). Every step can be the last one: `copied` knows what was begun (`going`) and what is
   still to be moved (`old`). */

import path from 'node:path';
import type { NoteDoc } from '../../shared/doc/types';
import type { CopyDoing } from '../../shared/drive';
import { isProgram } from '../../shared/files';
import { writeMarkdown } from '../../shared/markdown/write';
import type { CopiedRow, ExactNote, Library, OutRow } from '../library/library';
import { copyName } from '../library/safety';
import { headingsBehind } from './anchors';
import { hashOf } from './disk';
import { idName } from './exact';
import { ABOUT, aboutText, README_TEXT, whose } from './folder';
import { folderName, freeName, keepsName, nameKey, noteName, OWN, README, roomIn } from './names';
import { Later, NoSource, Put, Stop, type Round } from './put';

/** So many notes at once are a long round. */
const MANY = 100;
const WEEK = 7 * 86_400_000;

const json = (value: unknown) => Buffer.from(`${JSON.stringify(value)}\n`);

export class Copy extends Put {
  private long = false;
  private missing = 0;
  private readonly triedFiles = new Set<string>();

  async round(): Promise<Round> {
    let doing: CopyDoing = 'copied';
    try {
      await this.all();
      doing = this.later ?? 'copied';
    } catch (e) {
      if (!(e instanceof Stop)) {
        if (!this.on.stopped()) this.on.failed(e);
        doing = 'trouble';
      } else doing = e.doing ?? this.later ?? 'copied';
      // Where there is no room the journal must not keep some for itself: the next words typed need it.
      if (doing === 'full' && !this.on.stopped()) this.roomAgain();
    } finally {
      // Also when it was switched off in the middle: this asks nothing of the library, which may be closed already.
      if (this.long) this.library.longJournal(false);
    }
    return { doing, wrote: this.wrote, missing: this.missing };
  }

  private roomAgain(): void {
    if (this.long) this.library.longJournal(false);
    try {
      this.library.journalIn();
    } catch (e) {
      this.on.failed(e); // it is tried again when nobody is at the computer
    }
  }

  private async all(): Promise<void> {
    const { library } = this;
    if (!roomIn(this.root)) throw new Stop('long');
    // All that waits now. What is typed from here on belongs to the next round. A row of this very millisecond is left
    // too, since a second change could get the same time; so the clock first moves past what was queued just before,
    // or a folder chosen a moment ago would get none of its notes.
    await this.on.rest();
    this.goOn();
    const started = this.on.now();
    const waiting = library.outbox().filter((r) => r.at !== started);
    this.long = waiting.length > MANY;
    if (this.long) library.longJournal(true);
    await this.item(async () => {
      const owner = await this.reading(() => whose(this.on.disk, this.root, library.libraryId()));
      if (owner !== 'ours') throw new Stop(owner === 'gone' ? 'waiting' : 'other');
    });
    if (this.later) return;
    this.on.begun();
    if (library.copied('again', 'folder') && !(await this.item(() => this.findBefore()))) return;
    for (const row of library.allCopied('before')) this.before.set(nameKey(row.path), row);
    await this.tidy();
    for (const row of library.allCopied('md', 'old')) this.names.set(nameKey(row.path), `${row.kind}/${row.id}`);
    for (const row of library.allCopied('old')) await this.item(() => this.putAway(row));
    await this.item(() => this.folders());
    await this.item(() => this.put('own', 'readme', README, Buffer.from(this.on.readme ?? README_TEXT)));

    const notes = new Map(waiting.filter((r) => r.kind === 'note').map((r) => [r.id, r]));
    // A change of folders marks its notes too.
    for (const r of library.outbox()) if (r.kind === 'note' && this.linked.delete(r.id)) notes.set(r.id, r);
    while (notes.size) {
      for (const [id, row] of this.inOrder(notes)) {
        const all = await this.item(() => this.note(id));
        if (all) library.outboxDone([row]);
      }
      notes.clear();
      for (const r of library.outbox()) if (r.kind === 'note' && this.linked.delete(r.id)) notes.set(r.id, r);
      this.linked.clear();
    }
    for (const file of library.filesToCopy(this.every)) await this.item(() => this.file(file));
    const places = waiting.filter((r) => r.kind !== 'note');
    if (places.length) {
      const about = { app: 'Aven', format: 1 };
      const all = await this.item(async () => {
        const now = json({ ...about, ...library.exactPlaces() });
        await this.put('own', 'places', `${OWN}/places.json`, now);
      });
      if (all) library.outboxDone(places);
    }
    const loose = library.looseFiles();
    if (loose.length || library.copied('own', 'loose'))
      await this.item(() => this.put('own', 'loose', `${OWN}/files.json`, json({ app: 'Aven', format: 1, files: loose }))); // prettier-ignore
    await this.item(() => this.libraryCopy());
    for (const row of library.allCopied('old-folder')) await this.item(() => this.emptyFolder(row));
    if (this.every && !this.later) {
      for (const row of this.before.values()) await this.item(() => this.putAwayBefore(row));
      if (!this.later) library.againDone();
    }
    if (this.wrote)
      await this.item(() =>
        this.put('own', 'about', ABOUT, aboutText(library.libraryId(), this.on.computer, this.on.now())),
      );
  }

  /** Notes that have a file already come first, "Money Bill" before "Money Bill (2)": when a notebook is renamed each
      keeps its name in the new folder. */
  private inOrder(notes: Map<string, OutRow>): [string, OutRow][] {
    const paths = new Map(this.library.allCopied('md').map((r) => [r.id, r.path]));
    const place = (id: string) => paths.get(id) ?? '';
    return [...notes].sort(([a], [b]) => {
      const [x, y] = [place(a), place(b)];
      return Number(!x) - Number(!y) || x.length - y.length || (x < y ? -1 : Number(x > y));
    });
  }

  // ---- folders of notebooks ----------------------------------------------------------------------

  private async folders(): Promise<void> {
    const { library } = this;
    const books = library.notebooks();
    const rows = new Map(library.allCopied('folder').map((r) => [r.id, r]));
    const taken = new Set([OWN, README].map(nameKey));
    // A folder someone else made is shared: no file in it is ever touched. A file of that name is in the way.
    for (const e of await this.on.disk.list(this.root)) if (!e.folder) taken.add(nameKey(e.name));
    const wanted = (name: string) => folderName(name, this.room.folder);
    const keeps = (b: { id: string; name: string }) => {
      const now = rows.get(b.id)?.path;
      // Another way of writing the same name: on Windows that is the same folder, so its name stays.
      return now !== undefined && (keepsName(now, wanted(b.name)) || nameKey(now) === nameKey(wanted(b.name)));
    };
    for (const b of books) if (keeps(b)) taken.add(nameKey(rows.get(b.id)!.path));
    for (const b of books) {
      const kept = keeps(b) ? rows.get(b.id)!.path : null;
      if (kept !== null && rows.get(b.id)!.hash === b.name) continue;
      const name = kept ?? freeName(wanted(b.name), (key) => taken.has(key));
      taken.add(nameKey(name));
      library.setFolder(b.id, name, b.name).forEach((n) => this.linked.add(n));
    }
    for (const id of rows.keys()) if (!books.some((b) => b.id === id)) library.setFolder(id, null);
  }
  /** The folder a notebook had before, once nothing is in it. */
  private async emptyFolder(row: CopiedRow): Promise<void> {
    const inIt = (r: CopiedRow) => r.path.startsWith(`${row.path}/`);
    if (this.library.allCopied('md', 'old').some(inIt)) return; // later: one of them could not be moved yet
    const used = this.library.allCopied('folder').some((r) => nameKey(r.path) === nameKey(row.path));
    const there = used ? null : await this.on.disk.facts(this.at(row.path));
    if (there?.folder && !(await this.on.disk.list(this.at(row.path))).length) await this.toTrash(row.path);
    this.library.putAway('old-folder', row.path);
  }

  // ---- one note ----------------------------------------------------------------------------------

  private async note(id: string): Promise<void> {
    const { library } = this;
    const exact = library.exactNote(id);
    if (!exact) return;
    const name = idName(id);
    let waits: unknown = null;
    for (const f of exact.files) {
      try {
        await this.file({ id: String(f.id), name: String(f.name), mime: String(f.mime) });
      } catch (e) {
        await this.reason(e); // ends the round if the folder is gone or full
        waits ??= new Later('held');
      }
    }
    const { doc, ...columns } = exact.note;
    const head = JSON.stringify({ app: 'Aven', format: 1, note: columns, notebook: this.bookOf(exact), tags: exact.tags, comments: exact.comments, files: exact.files }); // prettier-ignore
    // The text of the note goes in as it stands in the library, to the letter.
    await this.put('note', id, `${OWN}/notes/${name}.json`, Buffer.from(`${head.slice(0, -1)},"doc":${doc}}\n`));
    this.goOn();
    await this.on.rest();
    let drawings = 0;
    if (exact.note.trashedAt === null) {
      const { text, pictures } = this.markdown(exact);
      for (const [i, svg] of pictures.entries()) await this.put('drawing', `${id}/${i + 1}`, this.drawing(id, i + 1), Buffer.from(svg)); // prettier-ignore
      drawings = pictures.length;
      await this.readable(exact, Buffer.from(text));
    } else await this.leave('md', id);
    for (let n = drawings + 1; library.copied('drawing', `${id}/${n}`); n += 1)
      await this.leave('drawing', `${id}/${n}`);
    if (waits) throw waits;
  }
  private drawing(id: string, n: number): string {
    return `${OWN}/files/drawing-${idName(id)}-${n}.svg`;
  }

  private markdown(exact: ExactNote): { text: string; pictures: string[] } {
    const { library } = this;
    const pictures: string[] = [];
    // Every note stands in the folder of a notebook, one step below the copy's own.
    const from = (row: CopiedRow | null) => (row ? `../${row.path}` : null);
    const { id, createdAt, updatedAt } = exact.note;
    const text = writeMarkdown(JSON.parse(exact.note.doc) as NoteDoc, {
      file: (file) => from(library.copied('file', file)),
      note: (note) => (note === id ? null : from(library.copied('md', note))),
      own: id,
      heading: headingsBehind((note) => {
        const other = note === id ? exact : library.exactNote(note);
        return other && { exact: other, title: this.titleOf(other) };
      }),
      drawing: (svg, n) => {
        pictures.push(svg);
        return `../${this.drawing(id, n)}`;
      },
      comments: exact.comments,
      head: {
        title: this.titleOf(exact),
        notebook: this.bookOf(exact),
        tags: exact.tags,
        createdAt,
        updatedAt,
      },
    });
    return { text, pictures };
  }
  private bookOf(exact: ExactNote): string {
    return this.library.notebooks().find((b) => b.id === exact.notebook)?.name ?? 'Inbox';
  }
  /** The line a readable file begins with. */
  private titleOf(exact: ExactNote): string {
    return exact.note.title.trim() || noteName(this.named(exact));
  }
  private named({ note }: ExactNote) {
    return { title: note.title, firstLine: note.text.split('\n')[0] ?? '', createdAt: note.createdAt };
  }

  /** The readable file: under the name it has, or a free one. */
  private async readable(exact: ExactNote, text: Buffer): Promise<void> {
    const { library } = this;
    const { id } = exact.note;
    const folder = library.copied('folder', exact.notebook)?.path;
    if (folder === undefined) throw new Later('trouble');
    const wanted = noteName(this.named(exact), this.room.note(folder));
    const own = `md/${id}`;
    let row = library.copied('md', id);
    let rel = row?.path ?? '';
    if (!row || path.posix.dirname(rel) !== folder || !keepsName(path.posix.basename(rel, '.md'), wanted)) {
      const names = await this.listed(folder);
      const hash = hashOf(text);
      const place = (name: string) => `${folder}/${name}.md`;
      const mine = row ? nameKey(row.path) : '';
      // A file that is just this one, and only not known any more, as after mending the library.
      const known = !this.names.has(nameKey(place(wanted))) && names.has(nameKey(`${wanted}.md`));
      const same = known && (await this.on.disk.hash(this.at(place(wanted))).catch(() => null)) === hash;
      const name = freeName(wanted, (_key, free) => {
        const key = nameKey(place(free));
        const owner = this.names.get(key);
        // Its old file is still to be moved away, and then the name is free.
        if (owner?.startsWith('old/')) throw new Later('held');
        if (key === mine || (same && free === wanted) || (!owner && this.before.has(key))) return false;
        return owner !== undefined || names.has(nameKey(`${free}.md`));
      });
      rel = place(name);
      // Only capitals or a joiner changed. On Windows both names are one file, so the old one goes first.
      if (row && rel !== row.path && nameKey(rel) === mine) {
        await this.leave('md', id);
        row = null;
      }
    }
    await this.put('md', id, rel, text);
    this.names.set(nameKey(rel), own);
    const before = this.before.get(nameKey(rel));
    if (before && this.before.delete(nameKey(rel))) library.putAway('before', before.path);
    if (row && row.path !== rel) {
      this.names.set(nameKey(row.path), `old/${row.path}`);
      // The note is written. If this one cannot be moved now, `old` remembers it.
      await this.item(() => this.putAway({ ...row, kind: 'old', id: row.path }));
    }
  }

  // ---- files of the library ----------------------------------------------------------------------

  private async file(f: { id: string; name: string; mime: string }): Promise<void> {
    if (this.believed(this.library.copied('file', f.id)) || this.triedFiles.has(f.id)) return;
    const from = this.library.fileOf(f.id)?.path;
    if (!from) return;
    let ext = path.extname(from);
    // A document keeps the ending it came with, so that it opens on a phone. A program never does.
    const own = path.extname(f.name).toLowerCase();
    if (ext === '.bin' && /^\.[0-9a-z]{1,8}$/.test(own) && !isProgram(f.name)) ext = own;
    this.triedFiles.add(f.id);
    try {
      if (!(await this.on.disk.facts(from))) throw new NoSource();
      await this.put('file', f.id, `${OWN}/files/${f.id}${ext}`, { from }, f.id);
    } catch (e) {
      if (!(e instanceof NoSource)) throw e;
      this.missing += 1;
    }
  }

  /** Once a week the safety copy of today, which was checked when it was made: the history is in it. */
  private async libraryCopy(): Promise<void> {
    const { library } = this;
    if (!copyIsDue(library, this.on.now())) return;
    const from = path.join(library.backups, copyName(this.on.now()));
    const hash = await this.on.disk.hash(from);
    try {
      if (hash) await this.put('own', 'library', `${OWN}/library-copy.db`, { from }, hash);
    } catch (e) {
      if (!(e instanceof NoSource)) throw e; // a new one was made meanwhile: it is taken the next time
    }
  }
}

export function copyIsDue(library: Library, now: number): boolean {
  const last = library.copied('own', 'library');
  return library.hasBackupToday() && (!last || now - last.at >= WEEK);
}
