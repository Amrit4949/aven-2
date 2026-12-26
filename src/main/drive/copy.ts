/* Writes what changed into the folder of the Drive copy. One round, one file after another. Rules:
     - a file is written beside its place, to the last byte, and only then moved there: what bears a real name is whole
     - before a file is written over or moved, its hash is held against what Aven wrote there. Changed by someone else,
       it goes to the trash there first. One that cannot be read now is left where it is, and waits
     - nothing is deleted, nothing in the folder is read into a note, and no folder is made above the copy's own
     - every step can be the last one: `copied` knows what was begun (`going`) and what is still to be moved (`old`) */

import path from 'node:path';
import type { NoteDoc } from '../../shared/doc/types';
import type { CopyDoing } from '../../shared/drive';
import { isProgram } from '../../shared/files';
import { writeMarkdown } from '../../shared/markdown/write';
import { dayOf } from '../../shared/text/days';
import type { CopiedKind, CopiedRow, ExactNote, Library, OutRow } from '../library/library';
import { copyName } from '../library/safety';
import { hashOf, Slow, type Disk, type Facts, type Source } from './disk';
import { ABOUT, aboutText, README_TEXT, whose } from './folder';
import { folderName, freeName, keepsName, nameKey, noteName, OWN, PART, README, roomIn } from './names';

export interface CopyOptions {
  disk: Disk;
  /** Aven is closing, or the copy was switched off. */
  stopped: () => boolean;
  /** Room for the window between two files. */
  rest: () => Promise<void>;
  /** A held file is tried again after so many ms, then in the next round. */
  waits: number[];
  now: () => number;
  /** The name of this computer, for `about.json`. */
  computer: string;
  /** The folder is there and is the right one: from here on files are written. */
  begun: () => void;
  /** Told of every error that is not the folder's. */
  failed: (error: unknown) => void;
}
export interface Round {
  doing: CopyDoing;
  /** How many files were written, and how many files of the library are missing or damaged there. */
  wrote: number;
  missing: number;
}

const HELD = ['EBUSY', 'EPERM', 'EACCES'];
const FULL = ['ENOSPC', 'EDQUOT'];
/** So many notes at once are a long round. */
const MANY = 100;
const WEEK = 7 * 86_400_000;
const codeOf = (e: unknown): string => String((e as { code?: unknown } | null)?.code ?? '');

/** The round is over. */
class Stop extends Error {
  constructor(readonly doing: CopyDoing | null) {
    super(String(doing));
  }
}
/** This file has to wait for the next round. */
class Later extends Error {
  constructor(readonly why: 'held' | 'trouble') {
    super(why);
  }
}
/** The library's own file is not there, or not whole. The copy never gets a damaged one. */
class NoSource extends Error {}

const json = (value: unknown) => Buffer.from(`${JSON.stringify(value)}\n`);
/** Ids are names here. One of the old app may be anything, or differ from another only in its capitals. */
const idName = (id: string) => (/^[0-9a-z-]{1,40}$/.test(id) ? id : hashOf(Buffer.from(id)));

export class Copy {
  private wrote = 0;
  private long = false;
  private missing = 0;
  private later: 'held' | 'trouble' | null = null;
  private heldInARow = 0;
  private waits: number[];
  private room: NonNullable<ReturnType<typeof roomIn>>;
  /** Whose a name in the copy is, by `nameKey` of its whole path. */
  private readonly names = new Map<string, string>();
  /** The names in a folder, as they are compared. */
  private readonly inside = new Map<string, Set<string>>();
  private readonly made = new Set<string>();
  private readonly triedFiles = new Set<string>();
  /** Notes that have to be written because one they link to has another place now. */
  private readonly linked = new Set<string>();

  constructor(
    private readonly library: Library,
    private readonly root: string,
    private readonly on: CopyOptions,
  ) {
    this.waits = on.waits;
    this.room = roomIn(root) ?? { folder: 0, note: () => 0 };
  }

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
    } finally {
      // Not when Aven is closing: the library may be closed already, and takes its journal in by itself.
      if (this.long && !this.on.stopped()) this.library.longJournal(false);
    }
    return { doing, wrote: this.wrote, missing: this.missing };
  }

  private async all(): Promise<void> {
    const { library } = this;
    if (!roomIn(this.root)) throw new Stop('long');
    // All that waits now. What is typed from here on belongs to the next round.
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
    await this.tidy();
    for (const row of library.allCopied('md', 'old')) this.names.set(nameKey(row.path), `${row.kind}/${row.id}`);
    for (const row of library.allCopied('old')) await this.item(() => this.putAway(row));
    await this.item(() => this.folders());
    await this.item(() => this.put('own', 'readme', README, Buffer.from(README_TEXT)));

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
    for (const file of library.filesToCopy()) await this.item(() => this.file(file));
    const places = waiting.filter((r) => r.kind !== 'note');
    if (places.length) {
      const about = { app: 'Aven', format: 1 };
      const all = await this.item(async () => {
        const now = json({ ...about, ...library.exactPlaces() });
        await this.put('own', 'places', `${OWN}/places.json`, now);
      });
      if (all) library.outboxDone(places);
    }
    await this.item(() => this.libraryCopy());
    for (const row of library.allCopied('old-folder')) await this.item(() => this.emptyFolder(row));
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

  // ---- one thing after another -------------------------------------------------------------------

  /** Does one thing. False: it has to wait, and the next one is done. */
  private async item(work: () => Promise<void>): Promise<boolean> {
    await this.on.rest();
    this.goOn();
    try {
      await work();
      this.heldInARow = 0;
      return true;
    } catch (e) {
      const why = await this.reason(e);
      if (why === 'held') this.heldInARow += 1;
      // The whole folder may not be written to: no need to wait half a minute for each of its files.
      if (this.heldInARow >= 3) this.waits = [];
      this.later = this.later === 'trouble' ? 'trouble' : why;
      return false;
    }
  }
  private goOn(): void {
    if (this.on.stopped()) throw new Stop(null);
  }

  /** Why something did not work: it waits, or the round is over. */
  private async reason(e: unknown): Promise<'held' | 'trouble'> {
    if (e instanceof Stop) throw e;
    this.goOn();
    if (e instanceof Later) return e.why;
    if (FULL.includes(codeOf(e))) throw new Stop('full');
    const there = await this.on.disk.facts(this.root).catch(() => null);
    if (!there?.folder) throw new Stop('waiting');
    if (HELD.includes(codeOf(e)) || e instanceof Slow) return 'held';
    this.on.failed(e);
    return 'trouble';
  }

  /** A file held by another program is asked for again a few times. */
  private async patiently<T>(work: () => Promise<T>): Promise<T> {
    for (let n = 0; ; n += 1) {
      try {
        return await work();
      } catch (e) {
        const wait = this.waits[n];
        if (!HELD.includes(codeOf(e)) || wait === undefined) throw e;
        await new Promise((done) => {
          setTimeout(done, wait);
        });
        this.goOn();
      }
    }
  }
  /** Whatever cannot be read now waits: it may be in the cloud only, and the computer offline. */
  private async reading<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await this.patiently(work);
    } catch (e) {
      if (e instanceof Stop) throw e;
      const there = await this.on.disk.facts(this.root).catch(() => null);
      throw there?.folder ? new Later('held') : new Stop('waiting');
    }
  }
  /** What stands in a file now. If it cannot be read, nothing is done with it. */
  private readHash(rel: string): Promise<string | null> {
    return this.reading(() => this.on.disk.hash(this.at(rel)));
  }

  // ---- files -------------------------------------------------------------------------------------

  private at(rel: string): string {
    return path.join(this.root, ...rel.split('/'));
  }
  /** Makes the folders a file stands in, one in the other. Never the copy's own: if that is gone, it fails. */
  private async makeFolders(rel: string): Promise<void> {
    const parts = rel.split('/').slice(0, -1);
    for (let n = 1; n <= parts.length; n += 1) {
      const folder = parts.slice(0, n).join('/');
      if (this.made.has(folder)) continue;
      await this.patiently(() => this.on.disk.mkdir(this.at(folder)));
      this.made.add(folder);
    }
  }
  private async listed(folder: string): Promise<Set<string>> {
    let names = this.inside.get(folder);
    if (!names) {
      names = new Set((await this.on.disk.list(this.at(folder))).map((e) => nameKey(e.name)));
      this.inside.set(folder, names);
    }
    return names;
  }
  private noted(rel: string, there: boolean): void {
    const names = this.inside.get(path.posix.dirname(rel));
    if (there) names?.add(nameKey(path.posix.basename(rel)));
    else names?.delete(nameKey(path.posix.basename(rel)));
  }

  /** What a cut-off round had begun: a file that got its name is known now, and half a one goes. */
  private async tidy(): Promise<void> {
    for (const row of this.library.allCopied('going'))
      await this.item(async () => {
        const cut = row.id.indexOf('/');
        const [kind, id] = [row.id.slice(0, cut) as CopiedKind, row.id.slice(cut + 1)];
        const there = await this.readHash(row.path);
        await this.patiently(() => this.on.disk.drop(this.at(row.path) + PART));
        if (there === row.hash) this.library.written(kind, id, row.path, row.hash).forEach((n) => this.linked.add(n));
        else this.library.notGoing(kind, id);
      });
  }

  /** Writes one file, if it is not there already with just these bytes. */
  private async put(kind: CopiedKind, id: string, rel: string, source: Source, known?: string): Promise<void> {
    const { library, on } = this;
    const hash = known ?? hashOf(source as Uint8Array);
    const row = library.copied(kind, id);
    if (row?.path === rel && row.hash === hash && (await on.disk.facts(this.at(rel)))) return;
    if (library.copied('going', `${kind}/${id}`)) throw new Later('held'); // begun, and not known yet how it ended
    await this.makeFolders(rel);
    for (let tries = 0; ; tries += 1) {
      const seen = await this.look(kind, id, rel, hash, row);
      if (seen === 'theirs') return;
      if (seen !== 'same') {
        library.going(kind, id, rel, hash);
        try {
          await this.part(rel, source, hash);
          // What was looked at may have been changed while this was written.
          if (!alike(await on.disk.facts(this.at(rel)), seen)) {
            await this.unbegin(kind, id, rel);
            if (tries) throw new Later('held');
            continue;
          }
          await this.patiently(() => on.disk.rename(this.at(rel) + PART, this.at(rel)));
        } catch (e) {
          if (!(e instanceof Stop)) await this.unbegin(kind, id, rel).catch(() => undefined);
          throw e;
        }
        this.wrote += 1;
      }
      library.written(kind, id, rel, hash).forEach((n) => this.linked.add(n));
      this.noted(rel, true);
      return;
    }
  }
  private async unbegin(kind: CopiedKind, id: string, rel: string): Promise<void> {
    await this.on.disk.drop(this.at(rel) + PART);
    this.library.notGoing(kind, id);
  }
  private async part(rel: string, source: Source, hash: string): Promise<void> {
    const part = this.at(rel) + PART;
    const write = () => this.patiently(() => this.on.disk.write(part, source));
    let got: string;
    try {
      got = await write();
    } catch (e) {
      if (codeOf(e) !== 'EEXIST') throw e;
      // Left by a power cut, or by someone else. It is not known, so it is not deleted.
      await this.aside(rel + PART);
      got = await write();
    }
    if (got !== hash) throw source instanceof Uint8Array ? new Later('trouble') : new NoSource();
  }

  /** Looks at the place a file is to be written to. What someone else changed there goes to the trash first. */
  private async look(
    kind: CopiedKind,
    id: string,
    rel: string,
    hash: string,
    row: CopiedRow | null,
  ): Promise<Facts | null | 'same' | 'theirs'> {
    const facts = await this.on.disk.facts(this.at(rel));
    if (!facts) return null;
    if (facts.folder) throw new Later('trouble');
    const there = await this.readHash(rel);
    if (there === null) return null;
    if (there === hash) return 'same';
    if (row?.path === rel && there === row.hash) return facts;
    // This one says whose folder it is: it may never be missing, not for a moment. It says the same as before.
    if (kind === 'own' && id === 'about') return 'theirs';
    // A name that is new for this note was free a moment ago. Whoever took it keeps it.
    if (kind === 'md' && row?.path !== rel) throw new Later('held');
    await this.aside(rel);
    return null;
  }

  /** The place in the trash of today for a file or folder of this name. */
  private async trashPlace(rel: string): Promise<string> {
    const folder = `${OWN}/trash/${dayOf(this.on.now())}`;
    await this.makeFolders(`${folder}/x`);
    const names = await this.listed(folder);
    const name = path.posix.basename(rel);
    const end = /^(.+?)((?:\.[0-9a-z]{1,8}|\.part-aven)+)$/i.exec(name);
    const [stem, ext] = end ? [end[1]!, end[2]!] : [name, ''];
    return `${folder}/${freeName(stem, (_key, free) => names.has(nameKey(free + ext)))}${ext}`;
  }
  private async toTrash(rel: string): Promise<string> {
    const place = await this.trashPlace(rel);
    await this.patiently(() => this.on.disk.rename(this.at(rel), this.at(place)));
    this.noted(place, true);
    this.noted(rel, false);
    return place;
  }
  private async aside(rel: string): Promise<void> {
    this.library.keepTheirs(rel, await this.toTrash(rel));
  }
  /** A file under a name that is not wanted any more. */
  private async putAway(row: CopiedRow): Promise<void> {
    const there = await this.readHash(row.path);
    if (there !== null) {
      const place = await this.toTrash(row.path);
      if (there !== row.hash) this.library.keepTheirs(row.path, place);
    }
    this.library.putAway('old', row.path);
    this.names.delete(nameKey(row.path));
  }
  private async leave(kind: CopiedKind, id: string): Promise<void> {
    const row = this.library.copied(kind, id);
    if (!row) return;
    this.library.leave(kind, id).forEach((n) => this.linked.add(n));
    this.names.set(nameKey(row.path), `old/${row.path}`);
    await this.putAway({ ...row, kind: 'old', id: row.path });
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
    const head = JSON.stringify({ app: 'Aven', format: 1, note: columns, tags: exact.tags, comments: exact.comments, files: exact.files }); // prettier-ignore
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
    const { id, title, createdAt, updatedAt } = exact.note;
    const text = writeMarkdown(JSON.parse(exact.note.doc) as NoteDoc, {
      file: (file) => from(library.copied('file', file)),
      note: (note) => (note === id ? null : from(library.copied('md', note))),
      drawing: (svg, n) => {
        pictures.push(svg);
        return `../${this.drawing(id, n)}`;
      },
      comments: exact.comments,
      head: {
        title: title.trim() || noteName(this.named(exact)),
        notebook: library.notebooks().find((b) => b.id === exact.notebook)?.name ?? 'Inbox',
        tags: exact.tags,
        createdAt,
        updatedAt,
      },
    });
    return { text, pictures };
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
        if (key === mine || (same && free === wanted)) return false;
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
    if (row && row.path !== rel) {
      this.names.set(nameKey(row.path), `old/${row.path}`);
      // The note is written. If this one cannot be moved now, `old` remembers it.
      await this.item(() => this.putAway({ ...row, kind: 'old', id: row.path }));
    }
  }

  // ---- files of the library ----------------------------------------------------------------------

  private async file(f: { id: string; name: string; mime: string }): Promise<void> {
    if (this.library.copied('file', f.id) || this.triedFiles.has(f.id)) return;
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
const alike = (now: Facts | null, seen: Facts | null) =>
  now === null || seen === null ? now === seen : now.size === seen.size && now.mtimeMs === seen.mtimeMs;
