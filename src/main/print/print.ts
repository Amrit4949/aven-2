/* Printing and PDF. It only reads the library: the notes are read one by one and handed to the hidden page, and
   the window stays free meanwhile. One job at a time, which can be stopped between any two notes and while the
   pages are made. */

import path from 'node:path';
import type { News } from '../../shared/api';
import { headingKey, headingLinksIn } from '../../shared/doc/headings';
import { spacingOf } from '../../shared/doc/look';
import { readFacts } from '../../shared/doc/read';
import type { NoteDoc } from '../../shared/doc/types';
import {
  printOptions,
  type PrintDone,
  type PrintHead,
  type PrintNote,
  type PrintOptions,
  type PrintPreview,
} from '../../shared/print';
import type { Disk } from '../drive/disk';
import type { KeepOut } from '../drive/place';
import { nameFor, noPlace, writeNew } from '../export/newFile';
import type { Library, PageLook } from '../library/library';
import { why } from '../library/trouble';
import type { PageOfPrint } from './page';

export interface PrintNeeds {
  library: () => Library;
  open: () => Promise<PageOfPrint>;
  tell: (news: News) => void;
  /** The system's dialog for where to save, with this name ready. Null: nothing was chosen. */
  ask: (name: string) => Promise<string | null>;
  keepOut: () => KeepOut;
  disk: Disk;
}

/** So much is drawn as the preview; the PDF holds all of them. */
const PREVIEW_NOTES = 12;
const PREVIEW_WORDS = 120_000;

const breathe = () =>
  new Promise<void>((done) => {
    setImmediate(done);
  });

/** What of a note's look goes onto paper: its letters, and the room between them and between its blocks. */
const lookOf = (page: string): Pick<PrintNote, 'font' | 'spacing' | 'room'> => {
  try {
    const look = JSON.parse(page) as PageLook;
    const { font } = look;
    const room = look.room === 'more';
    return { font: font === 'serif' || font === 'mono' ? font : 'sans', spacing: spacingOf(look), room };
  } catch {
    return { font: 'sans', spacing: 0, room: false };
  }
};

/** One note as the page takes it; null if it is not in the library. */
export function printNote(library: Library, id: string): PrintNote | null {
  const exact = library.exactNote(id);
  if (!exact) return null;
  const { note, comments } = exact;
  const doc = JSON.parse(note.doc) as NoteDoc;
  const name = note.title.trim() || (note.text.split('\n')[0] ?? '').trim().slice(0, 120) || 'Untitled';
  const heads = headingLinksIn(doc);
  const words = library.headingNames(heads);
  return {
    title: note.title,
    name,
    ...lookOf(note.page),
    doc,
    comments: comments.map((c) => ({ id: c.id, quote: c.quote, text: c.text, done: c.doneAt !== null })),
    links: Object.fromEntries(library.titles(readFacts(doc).noteLinks).map((l) => [l.id, l.name])),
    headings: Object.fromEntries(
      heads.flatMap(([to, anchor], i) => (words[i] ? [[headingKey(to, anchor), words[i]]] : [])),
    ),
  };
}

/** What the list in front calls each note, and what the whole is called: the note, or the notebook of all. */
export async function headOf(library: Library, ids: string[], options: PrintOptions): Promise<PrintHead> {
  const names: string[] = [];
  const books = new Set<string>();
  for (const [i, id] of ids.entries()) {
    if (i && i % 20 === 0) await breathe();
    const exact = library.exactNote(id);
    if (!exact) continue;
    const { title, text } = exact.note;
    names.push(title.trim() || (text.split('\n')[0] ?? '').trim().slice(0, 120) || 'Untitled');
    books.add(exact.notebook);
  }
  const [book] = books;
  const notebook = books.size === 1 ? library.notebooks().find((b) => b.id === book)?.name : undefined;
  return {
    title: names.length === 1 ? names[0]! : (notebook ?? 'Notes'),
    front: options.list && names.length > 1 ? names : null,
    several: names.length > 1,
  };
}

const ids = (value: unknown): string[] => {
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string') || !value.length)
    throw new Error('Not allowed');
  return value;
};

export class Printing {
  private page: PageOfPrint | null = null;
  private busy = false;
  private stopping = false;

  constructor(private readonly on: PrintNeeds) {}

  get atWork(): boolean {
    return this.busy;
  }

  /** The first notes, as the dialog shows them. */
  async preview(noteIds: string[], options: PrintOptions): Promise<PrintPreview> {
    const all = ids(noteIds);
    const library = this.on.library();
    const notes: PrintNote[] = [];
    let words = 0;
    for (const id of all) {
      if (notes.length >= PREVIEW_NOTES || words > PREVIEW_WORDS) break;
      const note = printNote(library, id);
      if (!note) continue;
      words += JSON.stringify(note.doc).length;
      notes.push(note);
    }
    return { head: await headOf(library, all, printOptions(options)), notes, total: all.length };
  }

  stop(): void {
    if (!this.busy) return;
    this.stopping = true;
    this.page?.close();
  }

  /** Where the PDF goes is asked first, then it is made. */
  async pdf(noteIds: string[], options: PrintOptions): Promise<PrintDone> {
    return this.job(noteIds, options, async (head, make) => {
      const chosen = await this.on.ask(`${nameFor('', head.title, 'Notes')}.pdf`);
      if (chosen === null) return { how: 'cancelled' };
      const folder = path.dirname(chosen);
      const no = await noPlace(this.on.disk, folder, this.on.keepOut());
      if (no) return { how: 'refused', why: no };
      const page = await make();
      const bytes = await page.pdf();
      if (this.stopping) return { how: 'stopped' };
      const stem = path.basename(chosen).replace(/\.pdf$/i, '');
      return { how: 'saved', name: await writeNew(folder, stem, '.pdf', bytes) };
    });
  }

  async paper(noteIds: string[], options: PrintOptions): Promise<PrintDone> {
    return this.job(noteIds, options, async (_head, make) => {
      const page = await make();
      return (await page.paper()) ? { how: 'printed' } : { how: 'cancelled' };
    });
  }

  private async job(
    noteIds: string[],
    given: PrintOptions,
    work: (head: PrintHead, make: () => Promise<PageOfPrint>) => Promise<PrintDone>,
  ): Promise<PrintDone> {
    const all = ids(noteIds);
    const options = printOptions(given);
    if (this.busy) throw new Error('Not allowed');
    this.busy = true;
    this.stopping = false;
    try {
      const library = this.on.library();
      const head = await headOf(library, all, options);
      return await work(head, () => this.fill(library, all, head, options));
    } catch (e) {
      if (this.stopping) return { how: 'stopped' };
      const reason = why(e);
      if (reason === 'other') throw e;
      return { how: 'wrong', why: reason };
    } finally {
      this.page?.close();
      this.page = null;
      this.busy = false;
    }
  }

  private async fill(library: Library, all: string[], head: PrintHead, options: PrintOptions): Promise<PageOfPrint> {
    const page = await this.on.open();
    this.page = page;
    this.goOn();
    await page.call('start', head, options);
    let done = 0;
    this.on.tell({ about: 'print', done, total: all.length });
    for (const id of all) {
      this.goOn();
      const note = printNote(library, id);
      if (note) await page.call('add', note);
      done += 1;
      this.on.tell({ about: 'print', done, total: all.length });
      await breathe();
    }
    await page.call('finish');
    this.goOn();
    return page;
  }

  private goOn(): void {
    if (this.stopping) throw new Error('Stopped');
  }
}
