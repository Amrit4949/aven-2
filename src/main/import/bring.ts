/* One run over what was chosen: looked at (nothing is written) or brought in. Both go the same way, so that what was
   promised is what comes. It only adds: a note of a file is always a new note, and nothing that is in the library
   already changes. The files are only read. */

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type { DocNode } from '../../shared/doc/types';
import { MAX_FILE } from '../../shared/files';
import { enexDate } from '../../shared/import/enex';
import type { WordsKind } from '../../shared/import/page';
import { decodeText } from '../../shared/import/text';
import { titled } from '../../shared/import/title';
import {
  MAX_WORDS_FILE,
  stemOf,
  type ImportAsk,
  type ImportLook,
  type ImportReport,
  type Incoming,
  type Problem,
  type Ref,
  type Trouble,
} from '../../shared/import/types';
import type { Files } from '../files/files';
import type { Library } from '../library/library';
import { readEnex, type EnexItem, type Resource } from './enexFile';
import type { ReadingPage } from './page';
import { headingsAt } from './headings';
import { placedRefs, put, type Placed } from './resolve';
import { walk, type Found, type Walked } from './walk';

export interface Tools {
  library: () => Library;
  files: Files;
  page: () => Promise<ReadingPage>;
  /** How far: bytes of what was chosen, and notes. */
  tell: (done: number, total: number, notes: number) => void;
  stop: () => boolean;
}

/** So many are listed by name; the rest are counted. */
const MOST_PROBLEMS = 500;
const rest = () => new Promise<void>((done) => void setImmediate(done));
const short = (hex: string) => hex.slice(0, 32);

async function hashOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return short(hash.digest('hex'));
}

const WORDS: Record<string, WordsKind> = { markdown: 'markdown', text: 'text', html: 'html' };

class Run {
  private readonly look: ImportLook;
  private readonly report: ImportReport;
  private readonly walked: Walked;
  private page: ReadingPage | null = null;
  private copied = false;
  private readonly said = new Set<string>();
  private written = 0;
  private done = 0;
  private total = 0;
  /** The files a note has named. */
  private readonly used = new Set<string>();
  private readonly pictures = new Set<string>();
  private readonly docs = new Set<string>();
  /** What was brought in before this run, by its mark, and the note it became. */
  private readonly before: Map<string, string>;
  /** The notebooks, by their name in small letters. */
  private books = new Map<string, string>();
  private into: string | null = null;
  /** The id each note file of this run will get or has, by its path. */
  private readonly ids = new Map<string, string>();
  private readonly keys = new Map<string, string>();
  private titles: Map<string, string> | null = null;
  /** The headings of a file of this run, or of the note it became before. */
  private readonly headingAt = headingsAt(async (file) => {
    const here = this.ask?.again ? undefined : this.before.get(this.keys.get(file) ?? '');
    if (here) return this.tools.library().readNote(here);
    const found = this.walked.files.find((f) => f.path === file);
    const got = found ? await this.words(found) : null;
    if (typeof got !== 'object' || !got) return null;
    const { title, blocks } = titled(got.title, got.blocks);
    return { title, doc: { type: 'doc', content: blocks } };
  });

  constructor(
    walked: Walked,
    from: string,
    private readonly ask: ImportAsk | null,
    private readonly tools: Tools,
  ) {
    this.walked = walked;
    this.look = { notes: 0, pictures: 0, files: 0, folders: walked.folders, already: 0, problems: [], more: 0, from, stopped: false }; // prettier-ignore
    this.report = { notes: 0, pictures: 0, files: 0, already: 0, trashed: 0, notebooks: [], problems: [], more: 0, stopped: false, first: null }; // prettier-ignore
    this.before = tools.library().broughtKeys();
    for (const p of walked.problems) this.problem(p.name, p.what);
  }

  private problem(name: string, what: Trouble): void {
    const key = `${what} ${name}`;
    if (this.said.has(key)) return;
    this.said.add(key);
    for (const told of [this.look, this.report])
      if (told.problems.length < MOST_PROBLEMS) told.problems.push({ name, what } satisfies Problem);
      else told.more += 1;
  }

  private told(): void {
    this.tools.tell(this.done, this.total, this.ask ? this.report.notes : this.look.notes);
  }

  private stopped(): boolean {
    if (!this.tools.stop()) return false;
    this.look.stopped = true;
    this.report.stopped = true;
    return true;
  }

  /** Asks the reading page. One that broke or hung over a note is closed, and the next note gets a new one: else
      every note after it would be lost too. */
  private async readBy<T>(work: (page: ReadingPage) => Promise<T>): Promise<T> {
    this.page ??= await this.tools.page();
    try {
      return await work(this.page);
    } catch (e) {
      this.page.close();
      this.page = null;
      throw e;
    }
  }

  // ---- the notebooks and the first write --------------------------------------------------------

  private bookNamed(name: string): string {
    const key = name.trim().toLowerCase();
    let id = this.books.get(key);
    if (!id) {
      id = this.tools.library().saveNotebook({ name: name.trim() }).id;
      this.books.set(key, id);
    }
    if (!this.report.notebooks.includes(name.trim())) this.report.notebooks.push(name.trim());
    return id;
  }

  /** Before the first write: a safety copy, and the notebooks that are there. */
  private async copyFirst(): Promise<void> {
    if (this.copied) return;
    await this.tools.library().copyBefore('bringing-in');
    this.copied = true;
    // Thousands of notes, one by one: SQLite's journal may grow meanwhile, and goes into the library when nobody is at
    // the computer. Else each time it is full a write stands for up to half a second on a slow disk.
    this.tools.library().longJournal(true);
    for (const b of this.tools.library().notebooks()) this.books.set(b.name.trim().toLowerCase(), b.id);
  }

  private home(folder: string | null): string {
    if (folder) return this.bookNamed(folder);
    const into = this.ask!.into;
    if ('name' in into) return (this.into ??= this.bookNamed(into.name));
    if (!this.into) {
      const book = this.tools
        .library()
        .notebooks()
        .find((b) => b.id === into.id);
      this.into = book?.id ?? 'inbox';
      if (!this.report.notebooks.includes(book?.name ?? 'Inbox')) this.report.notebooks.push(book?.name ?? 'Inbox');
    }
    return this.into;
  }

  private async write(note: Parameters<Library['takeIn']>[0]): Promise<void> {
    this.tools.library().takeIn(note);
    this.report.notes += 1;
    this.report.first ??= note.id!;
    if (note.trashedAt) this.report.trashed += 1;
    // Now and then all of it is put on the disk beside the app, so that a note typed in meanwhile need not wait.
    if ((this.written += 1) % 10 === 0) await this.tools.library().onDisk();
  }

  private noteTitled(title: string): string | null {
    const key = title.trim().toLowerCase();
    for (const [file, id] of this.ids) if (stemOf(file).toLowerCase() === key) return id;
    const library = this.tools.library();
    this.titles ??= new Map(library.titles(library.listIds({}, 'updated')).map((t) => [t.name.trim().toLowerCase(), t.id])); // prettier-ignore
    return this.titles.get(key) ?? null;
  }

  /** "[[Title]]" of a Markdown file leads to the note of that name, where there is one. */
  private linked(blocks: DocNode[]): DocNode[] {
    return blocks.map((n) => {
      if (n.type === 'noteLink' && !n.attrs?.id) {
        const id = this.noteTitled(String(n.attrs?.title ?? ''));
        return { ...n, attrs: { ...n.attrs, id } };
      }
      return n.content ? { ...n, content: this.linked(n.content) } : n;
    });
  }

  private count(): void {
    this.look.pictures = this.pictures.size;
    this.look.files = this.docs.size;
    this.report.pictures = this.pictures.size;
    this.report.files = this.docs.size;
  }

  private useFile = (what: string, as: 'picture' | 'file') => {
    this.used.add(what);
    (as === 'picture' ? this.pictures : this.docs).add(what);
  };

  // ---- a file that is one note --------------------------------------------------------------------

  /** A file of words, read; or what is wrong with it. */
  private async words(found: Found): Promise<(Incoming & { plain: boolean; letters: boolean }) | Trouble> {
    const facts = await stat(found.path);
    if (!facts.size) return 'empty';
    if (facts.size > MAX_WORDS_FILE) return 'too-large';
    const bytes = await readFile(found.path);
    const decoded = decodeText(bytes, found.kind === 'html');
    if (decoded.binary) return 'not-text';
    if (!decoded.text.trim()) return 'empty';
    const got = await this.readBy((page) => page.file(decoded.text, WORDS[found.kind]!, found.name));
    return { ...got, letters: decoded.text.includes('�') };
  }

  private async wordsNote(found: Found): Promise<void> {
    const facts = await stat(found.path);
    const got = await this.words(found);
    if (typeof got === 'string') return this.problem(found.name, got);
    if (got.letters) this.problem(found.name, 'letters');
    for (const t of got.troubles) this.problem(found.name, t);
    if (got.plain) this.problem(found.name, 'plain');
    const key = this.keys.get(found.path)!;
    const skipped = this.before.has(key) && !this.ask?.again;
    if (this.before.has(key)) this.look.already += 1;
    if (skipped) this.report.already += 1;
    const nothing = !got.blocks.length && !got.title;
    // Before the first file or note is written.
    if (this.ask && !skipped && !nothing) await this.copyFirst();
    // What a note names is its own also when the note is here already: it is nothing by itself.
    const placed = await placedRefs({
      from: found,
      refs: got.refs,
      files: this.ask && !skipped && !nothing ? this.tools.files : null,
      noteAt: (file) => this.ids.get(file) ?? null,
      headingAt: this.headingAt,
      used: skipped ? (what) => this.used.add(what) : this.useFile,
      trouble: (what) => this.problem(found.name, what),
    });
    if (skipped) return;
    if (nothing) return this.problem(found.name, 'empty');
    this.look.notes += this.before.has(key) && !this.ask ? 0 : 1;
    if (!this.ask) return;

    let blocks = put(
      got.blocks,
      (src) => (src.startsWith('aven-ref:') ? (placed[refOf(src)] ?? null) : null),
      (src) => got.refs[refOf(src)]?.label ?? '',
    );
    const headed = titled(got.title, this.linked(blocks));
    blocks = headed.blocks;
    const changed = got.updatedAt ?? Math.round(facts.mtimeMs);
    const written = got.createdAt ?? changed;
    await this.write({
      id: this.ids.get(found.path),
      notebookId: this.home(found.folder),
      title: headed.title,
      doc: { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] },
      tags: got.tags,
      kind: got.clip ? 'clip' : 'note',
      source: `${got.url ? `${got.url} ` : ''}file:${key}`,
      createdAt: written,
      updatedAt: changed,
      pinnedAt: got.pinned ? changed : null,
      trashedAt: got.trashed ? changed : null,
    });
  }

  // ---- a picture, a recording or a document by itself -------------------------------------------

  private async fileNote(found: Found): Promise<void> {
    const facts = await stat(found.path);
    if (!facts.size) return this.problem(found.name, 'empty');
    if (facts.size > MAX_FILE) return this.problem(found.name, 'too-large');
    const key = await hashOf(found.path);
    if (this.before.has(key)) {
      this.look.already += 1;
      if (!this.ask?.again) {
        this.report.already += 1;
        return;
      }
    }
    const picture = found.kind === 'picture';
    (picture ? this.pictures : this.docs).add(found.path);
    this.look.notes += this.before.has(key) && !this.ask ? 0 : 1;
    if (!this.ask) return;
    await this.copyFirst();
    const got = await this.tools.files.take([found.path], !picture, true);
    const taken = got.files[0];
    if (!taken) return this.problem(found.name, got.tooLarge.length ? 'too-large' : 'cannot-read');
    const node: DocNode =
      taken.picture && picture
        ? { type: 'picture', attrs: { id: taken.id, caption: '' } }
        : { type: found.kind === 'sound' ? 'recording' : 'attachment', attrs: { id: taken.id, name: found.name } };
    const at = Math.round(facts.mtimeMs);
    await this.write({
      id: randomUUID(),
      notebookId: this.home(found.folder),
      title: stemOf(found.name),
      doc: { type: 'doc', content: [{ type: 'paragraph', content: [node] }] },
      source: `file:${key}`,
      createdAt: at,
      updatedAt: at,
    });
  }

  // ---- exported notes -----------------------------------------------------------------------------

  private async exported(found: Found): Promise<void> {
    const facts = await stat(found.path);
    if (!facts.size) return this.problem(found.name, 'empty');
    const from = this.done;
    const write = this.ask !== null;
    const { seen } = await readEnex(
      found.path,
      {
        part: write ? () => this.tools.files.newPart() : null,
        stop: this.tools.stop,
        read: (bytes) => {
          this.done = from + bytes;
          this.told();
        },
      },
      async (item) => {
        try {
          await this.exportedNote(found, item, facts.mtimeMs);
        } finally {
          for (const r of item.resources) if (r.part) await rm(r.part, { force: true }).catch(() => undefined);
        }
        this.told();
      },
    );
    this.done = from;
    // "Stop" pressed inside the file: what came before it stays, and the report says so.
    this.stopped();
    if (!seen) this.problem(found.name, 'not-text');
  }

  private async exportedNote(found: Found, item: EnexItem, mtime: number): Promise<void> {
    const { note, resources } = item;
    const title = note.title || 'Untitled';
    const name = `${found.name}: ${title.slice(0, 80)}`;
    if (note.cut) this.problem(name, 'cut');
    if (note.tooLarge) this.problem(name, 'too-large');
    if (item.damaged) this.problem(name, 'resource');
    if (item.letters) this.problem(name, 'letters');
    const key = short(
      createHash('sha256')
        .update(JSON.stringify([note.title, note.content, note.created, resources.map((r) => r.md5)]))
        .digest('hex'),
    );
    if (this.before.has(key)) {
      this.look.already += 1;
      if (!this.ask?.again) {
        this.report.already += 1;
        return;
      }
    }
    const got = await this.readBy((page) => page.note(note.content));
    if (got.locked) this.problem(name, 'locked');
    if (got.lost) this.problem(name, 'no-picture');
    if (got.plain) this.problem(name, 'plain');
    if (note.more.length) this.problem(name, 'part');
    const created = enexDate(note.created);
    const updated = enexDate(note.updated);
    if ((note.created.trim() && created === null) || (note.updated.trim() && updated === null)) this.problem(name, 'date'); // prettier-ignore
    for (const r of resources) (r.mime.startsWith('image/') ? this.pictures : this.docs).add(r.md5);
    if (!this.ask) await this.beside(found, got.refs, name);
    this.look.notes += this.before.has(key) && !this.ask ? 0 : 1;
    if (!this.ask) return;

    await this.copyFirst();
    const kept = new Map<string, Placed>();
    for (const r of resources) kept.set(r.md5, await this.keep(r));
    const placed = await this.beside(found, got.refs, name);
    const named = new Set<string>();
    const md5 = (src: string) => src.slice('aven-media:'.length);
    let blocks = put(
      got.blocks,
      (src) => {
        if (!src.startsWith('aven-media:')) return placed[refOf(src)] ?? null;
        const found_ = kept.get(md5(src));
        if (found_) named.add(md5(src));
        else this.problem(name, 'no-picture');
        return found_ ?? { as: 'words', words: '(a picture that is not in the file)' };
      },
      (src) => got.refs[refOf(src)]?.label ?? '',
    );
    // What the text does not name comes at the end, so that nothing of the note is lost.
    const loose = resources.filter((r) => !named.has(r.md5)).map((r) => nodeOf(kept.get(r.md5)!));
    if (loose.length) blocks = [...blocks, ...loose.map((n): DocNode => ({ type: 'paragraph', content: [n] }))];
    if (note.more.length)
      blocks.push({ type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: note.more.join('\n') }] }); // prettier-ignore
    if (note.cut) blocks.push({ type: 'paragraph', content: [{ type: 'text', text: '(This note was cut off in its file.)' }] }); // prettier-ignore
    const headed = titled(title, blocks);
    blocks = headed.blocks;
    const written = created ?? updated ?? Math.round(mtime);
    await this.write({
      id: randomUUID(),
      notebookId: this.home(found.folder),
      title: headed.title,
      doc: { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] },
      tags: note.tags,
      source: `${/^https?:\/\/\S+$/i.test(note.url) ? `${note.url} ` : ''}file:${key}`,
      createdAt: written,
      updatedAt: updated ?? written,
    });
  }

  /** A picture written into the text of an exported note, or a link in it that is no address of the web: seldom, but
      its words must not go. */
  private beside(found: Found, refs: Ref[], name: string): Promise<Placed[]> {
    return placedRefs({
      from: found,
      refs,
      files: this.ask ? this.tools.files : null,
      noteAt: () => null,
      headingAt: () => Promise.resolve(null),
      used: this.useFile,
      trouble: (what) => this.problem(name, what),
    });
  }

  private async keep(r: Resource): Promise<Placed> {
    const picture = r.mime.startsWith('image/');
    const sound = r.mime.startsWith('audio/');
    const name = r.name || (picture ? 'picture' : sound ? 'recording' : 'file');
    const taken = await this.tools.files.adopt(r.part!, r.id, r.size, {
      kind: picture ? 'picture' : sound ? 'recording' : 'document',
      name,
      mime: r.mime || 'application/octet-stream',
    });
    if (picture && taken.picture) return { as: 'picture', id: taken.id };
    return { as: sound ? 'recording' : 'attachment', id: taken.id, name };
  }

  // ---- the run ------------------------------------------------------------------------------------

  private async one(work: () => Promise<void>, name: string): Promise<void> {
    try {
      await work();
    } catch (e) {
      // No room or a library that is held: nothing further can be written either.
      if (/^\[(full|locked|damaged)\]|SQLITE_(FULL|BUSY|CORRUPT)/.test(String((e as Error)?.message))) throw e;
      if ((e as { code?: string }).code === 'ENOSPC') throw e;
      this.problem(name, 'cannot-read');
    }
  }

  async go(): Promise<{ look: ImportLook; report: ImportReport }> {
    const { files } = this.walked;
    const sizes = new Map<string, number>();
    for (const f of files) sizes.set(f.path, (await stat(f.path).catch(() => null))?.size ?? 0);
    const noteFiles = files.filter((f) => !f.beside && f.kind in WORDS);
    const others = files.filter((f) => !f.beside && !(f.kind in WORDS) && f.kind !== 'enex');
    this.total = files.filter((f) => !f.beside).reduce((n, f) => n + sizes.get(f.path)!, 0);

    // Every note file gets its mark and its id first, so that they can name one another.
    for (const f of noteFiles) {
      if (this.stopped()) break;
      await this.one(async () => {
        if (sizes.get(f.path)! > MAX_WORDS_FILE) return void this.keys.set(f.path, '');
        const key = await hashOf(f.path);
        this.keys.set(f.path, key);
        const old = this.ask?.again ? undefined : this.before.get(key);
        this.ids.set(f.path, old ?? randomUUID());
      }, f.name);
      await rest();
    }

    let full = false;
    try {
      const order: [Found[], (f: Found) => Promise<void>][] = [
        [noteFiles, (f) => this.wordsNote(f)],
        [files.filter((f) => !f.beside && f.kind === 'enex'), (f) => this.exported(f)],
        [others, async (f) => (this.used.has(f.path) ? undefined : this.fileNote(f))],
      ];
      for (const [list, work] of order)
        for (const f of list) {
          if (this.stopped()) break;
          await this.one(() => work(f), f.name);
          this.done += sizes.get(f.path)!;
          this.count();
          this.told();
          await rest();
        }
    } catch (e) {
      full = /\[full\]|SQLITE_FULL|ENOSPC/.test(`${(e as Error).message} ${(e as { code?: string }).code}`);
      throw e;
    } finally {
      this.page?.close();
      if (this.copied) {
        const library = this.tools.library();
        library.longJournal(false);
        // The room that the journal took is needed for the next words typed.
        if (full) library.journalIn();
        // Waited for until it lies on the disk, with all that was written before it.
        await library.onDisk();
      }
    }
    this.count();
    return { look: this.look, report: this.report };
  }
}

/** Which of the refs a picture in the blocks stands for. */
const refOf = (src: string): number => (src.startsWith('aven-ref:') ? Number(src.slice('aven-ref:'.length)) : -1);

const nodeOf = (p: Placed): DocNode =>
  p.as === 'picture'
    ? { type: 'picture', attrs: { id: p.id, caption: '' } }
    : p.as === 'recording' || p.as === 'video' || p.as === 'attachment'
      ? { type: p.as, attrs: { id: p.id, name: p.name } }
      : { type: 'text', text: '' };

export async function runImport(
  chosen: string[],
  ask: ImportAsk | null,
  tools: Tools,
): Promise<{ look: ImportLook; report: ImportReport }> {
  const walked = await walk(chosen, tools.stop);
  const from = chosen.length === 1 ? path.basename(chosen[0]!) : `${chosen.length} files`;
  return new Run(walked, from, ask, tools).go();
}
