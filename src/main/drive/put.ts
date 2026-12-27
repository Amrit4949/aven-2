/* How the writer of the Drive copy puts one file into the folder. Rules:
     - a file is written beside its place, to the last byte, and only then moved there: what bears a real name is whole
     - before a file is written over or moved, its hash is held against what Aven wrote there. Changed by someone else,
       it goes to the trash there first. One that cannot be read now is left where it is, and waits
     - nothing is deleted, and no folder is made above the copy's own */

import path from 'node:path';
import type { CopyDoing } from '../../shared/drive';
import { dayOf } from '../../shared/text/days';
import type { CopiedKind, CopiedRow, Library } from '../library/library';
import { hashOf, Slow, type Disk, type Facts, type Source } from './disk';
import { idName, readExact } from './exact';
import { isOwnAbout } from './folder';
import { freeName, nameKey, OWN, PART, roomIn } from './names';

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
  /** What "Read me first.txt" says, where it is not the Drive copy (export). */
  readme?: string;
}
export interface Round {
  doing: CopyDoing;
  /** How many files were written, and how many files of the library are missing or damaged there. */
  wrote: number;
  missing: number;
}

const HELD = ['EBUSY', 'EPERM', 'EACCES'];
const FULL = ['ENOSPC', 'EDQUOT'];
const codeOf = (e: unknown): string => String((e as { code?: unknown } | null)?.code ?? '');

/** The round is over. */
export class Stop extends Error {
  constructor(readonly doing: CopyDoing | null) {
    super(String(doing));
  }
}
/** This file has to wait for the next round. */
export class Later extends Error {
  constructor(readonly why: 'held' | 'newer' | 'trouble') {
    super(why);
  }
}
/** The library's own file is not there, or not whole. The copy never gets a damaged one. */
export class NoSource extends Error {}

/** How a readable file of Aven's begins (`headOf` in `write.ts`). */
const OWN_HEAD =
  /^# [^\n]*\n\nNotebook: [^\n]* {2}\n(?:Tags: [^\n]* {2}\n)?Written: [^\n]* {2}\nChanged: [^\n]*\n\n---\n/;

export class Put {
  protected wrote = 0;
  protected later: 'held' | 'newer' | 'trouble' | null = null;
  /** Each file there is looked at, also those that Aven believes to be as it wrote them. */
  protected readonly every: boolean;
  /** From when on that was asked for: a file written or found good since is not read again, in no later round. */
  private readonly since: number;
  /** The folder was written to before, and what lies there is not in `copied`. */
  protected readonly used: boolean;
  /** Readable files of that time, by `nameKey`. */
  protected readonly before = new Map<string, CopiedRow>();
  protected heldInARow = 0;
  protected waits: number[];
  protected room: NonNullable<ReturnType<typeof roomIn>>;
  /** Whose a name in the copy is, by `nameKey` of its whole path. */
  protected readonly names = new Map<string, string>();
  /** The names in a folder, as they are compared. */
  protected readonly inside = new Map<string, Set<string>>();
  protected readonly made = new Set<string>();
  /** Notes that have to be written because one they link to has another place now. */
  protected readonly linked = new Set<string>();

  constructor(
    protected readonly library: Library,
    protected readonly root: string,
    protected readonly on: CopyOptions,
  ) {
    this.waits = on.waits;
    this.room = roomIn(root) ?? { folder: 0, note: () => 0 };
    const again = library.allCopied('again');
    this.every = again.length > 0;
    this.since = Math.max(0, ...again.map((r) => r.at));
    this.used = again.some((r) => r.id !== 'all');
  }

  // ---- one thing after another -------------------------------------------------------------------

  /** Does one thing. False: it has to wait, and the next one is done. */
  protected async item(work: () => Promise<void>): Promise<boolean> {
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
      const worst = ['held', 'newer', 'trouble'] as const;
      this.later = worst[Math.max(worst.indexOf(why), this.later ? worst.indexOf(this.later) : 0)]!;
      return false;
    }
  }
  protected goOn(): void {
    if (this.on.stopped()) throw new Stop(null);
  }

  /** Why something did not work: it waits, or the round is over. */
  protected async reason(e: unknown): Promise<'held' | 'newer' | 'trouble'> {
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
  protected async reading<T>(work: () => Promise<T>): Promise<T> {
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

  protected at(rel: string): string {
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
  protected async listed(folder: string): Promise<Set<string>> {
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
  protected async tidy(): Promise<void> {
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

  // ---- a folder that was used before -------------------------------------------------------------

  /** Looks through a folder that holds an earlier copy of this library: which readable files are Aven's own, and
      whether it holds a note that is not here. That one has to be brought back first. */
  protected async findBefore(): Promise<void> {
    const { disk } = this.on;
    const here = new Set(this.library.noteIds().map((id) => `${idName(id)}.json`));
    for (const e of await this.reading(() => disk.list(this.at(`${OWN}/notes`)))) {
      if (e.folder || !e.name.endsWith('.json') || here.has(e.name)) continue;
      if (readExact(await this.reading(() => disk.text(this.at(`${OWN}/notes/${e.name}`))))) throw new Later('newer');
    }
    const found: string[] = [];
    for (const folder of await this.reading(() => disk.list(this.root))) {
      if (!folder.folder || folder.name === OWN) continue;
      for (const e of await this.reading(() => disk.list(this.at(folder.name)))) {
        const rel = `${folder.name}/${e.name}`;
        if (e.folder || !/\.md$/i.test(e.name)) continue;
        if (OWN_HEAD.test((await this.reading(() => disk.text(this.at(rel)))) ?? '')) found.push(rel);
        this.goOn();
      }
    }
    this.library.foundBefore(found);
  }
  protected async putAwayBefore(row: CopiedRow): Promise<void> {
    // One that cannot be read now is left where it is, as any other.
    if ((await this.readHash(row.path)) !== null) await this.toTrash(row.path);
    this.library.putAway('before', row.path);
  }
  /** Whether what lies there and differs is Aven's own, from before. */
  private async fromBefore(kind: CopiedKind, id: string, rel: string, row: CopiedRow | null): Promise<boolean> {
    if (kind === 'md') return this.before.has(nameKey(rel));
    if (!this.used || row !== null) return false;
    if (kind !== 'note') return true;
    const there = readExact(await this.reading(() => this.on.disk.text(this.at(rel))));
    const here = this.library.exactNote(id);
    if (there && here && there.note.updatedAt > here.note.updatedAt) throw new Later('newer');
    return true;
  }

  // ---- writing -----------------------------------------------------------------------------------

  /** Writes one file, if it is not there already with just these bytes. */
  protected async put(kind: CopiedKind, id: string, rel: string, source: Source, known?: string): Promise<void> {
    const { library, on } = this;
    const hash = known ?? hashOf(source as Uint8Array);
    const row = library.copied(kind, id);
    if (this.believed(row) && row?.path === rel && row.hash === hash && (await on.disk.facts(this.at(rel)))) return;
    if (library.copied('going', `${kind}/${id}`)) throw new Later('held'); // begun, and not known yet how it ended
    await this.makeFolders(rel);
    for (let tries = 0; ; tries += 1) {
      const seen = await this.look(kind, id, rel, hash, row);
      if (seen === 'theirs') return;
      if (seen !== 'same') {
        library.going(kind, id, rel, hash);
        const kept = library.onDisk();
        kept.catch(() => undefined); // told below, unless the file itself fails first
        try {
          await this.part(rel, source, hash);
          // Only now may it get its name: also after a power cut Aven knows that this file is its own.
          await kept;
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
  /** Whether what is known of a file is enough, without reading it. */
  protected believed(row: CopiedRow | null): boolean {
    return row !== null && (!this.every || row.at > this.since);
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
      // Left by a power cut. Nobody else gives a file this ending, so nobody is told of one. It is not known any
      // more, so it is not deleted either.
      await this.toTrash(rel + PART);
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
    // This one says whose folder it is: it may never be missing, not for a moment, so it is never moved aside. It is
    // written over only if it is word for word as Aven on this computer writes it.
    if (kind === 'own' && id === 'about')
      return (await isOwnAbout(this.on.disk, this.root, this.library.libraryId(), this.on.computer)) ? facts : 'theirs';
    if (await this.fromBefore(kind, id, rel, row)) {
      await this.toTrash(rel);
      return null;
    }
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
  protected async toTrash(rel: string): Promise<string> {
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
  protected async putAway(row: CopiedRow): Promise<void> {
    const there = await this.readHash(row.path);
    if (there !== null) {
      const place = await this.toTrash(row.path);
      if (there !== row.hash) this.library.keepTheirs(row.path, place);
    }
    this.library.putAway('old', row.path);
    this.names.delete(nameKey(row.path));
  }
  protected async leave(kind: CopiedKind, id: string): Promise<void> {
    const row = this.library.copied(kind, id);
    if (!row) return;
    this.library.leave(kind, id).forEach((n) => this.linked.add(n));
    this.names.set(nameKey(row.path), `old/${row.path}`);
    await this.putAway({ ...row, kind: 'old', id: row.path });
  }
}
const alike = (now: Facts | null, seen: Facts | null) =>
  now === null || seen === null ? now === seen : now.size === seen.size && now.mtimeMs === seen.mtimeMs;
