/* Puts the pen marks of old notes on their words, one note after another. Each note is whole by itself, so
   that this can be stopped after any of them. What is not sure is shown as pictures of the old page. */

import { setImmediate as breathe } from 'node:timers/promises';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import type { OldPageJob } from '../../shared/ink/oldPage';
import { OLD_PAGE, type InkDone, type InkResult } from '../../shared/old';
import type { InkCase, Library } from '../library/library';
import { CopyNotWhole } from '../library/safety';
import { why } from '../library/trouble';
import { strokesOf } from './files';
import type { PageOfOld } from './oldPage';
import { turnNote } from './turn';
import { text, type OldNote, type OldRecord } from './types';

const FONTS: Record<string, string> = {
  serif: 'Georgia, Gelasio, serif',
  slab: 'Rockwell, Georgia, serif',
  mono: 'Consolas, monospace',
};
export const OLD_PAGE_WORDS = 'The old page with its pen marks';

export interface InkRun {
  library: Library;
  open: () => Promise<PageOfOld>;
  /** Every note again, also those that have their marks. */
  again: boolean;
  /** One note that a person has open: it comes last, so that the window can read it again at once. */
  last?: string | null;
  stop: () => boolean;
  tell: (done: number, total: number) => void;
}

/** Answers how many notes were gone through, and how many could not be. Those wait for the next time. */
export async function placeInk(run: InkRun): Promise<InkDone> {
  const { library, stop, tell } = run;
  const ids = library.waitingInk(run.again);
  const out: InkDone = { done: 0, failed: 0, stopped: false };
  if (!ids.length) return out;
  if (run.last) {
    const own = new Set(ids.filter((id) => library.noteOfInk(id) === run.last));
    ids.sort((a, b) => Number(own.has(a)) - Number(own.has(b)));
  }
  // Before the first thing is written, and only then: a note that fails at every start must not leave a copy each time.
  let copied: Promise<string> | null = null;
  const copyFirst = () => (copied ??= library.copyBefore('pen-marks'));
  let page: PageOfOld | null = null;
  try {
    tell(0, ids.length);
    for (const id of ids) {
      if (stop()) {
        out.stopped = true;
        break;
      }
      try {
        page ??= await run.open();
        await oneNote(library, page, id, copyFirst);
      } catch (e) {
        // No room, or the file is held: nothing further can work now. Any other fault belongs to this note, and
        // its page may be broken, so the next one gets a new page.
        if (e instanceof CopyNotWhole || why(e) !== 'other') throw e;
        out.failed += 1;
        page?.close();
        page = null;
      }
      out.done += 1;
      tell(out.done, ids.length);
      await breathe();
    }
  } finally {
    page?.close();
  }
  return out;
}

async function oneNote(library: Library, page: PageOfOld, id: string, copyFirst: () => Promise<string>): Promise<void> {
  // If someone writes in the note while it is looked at, it is looked at once more, as one that was changed.
  for (let tries = 0; tries < 3; tries += 1) {
    const c = library.inkCase(id);
    if (!c) return;
    const { doc, result, pictures } = await find(library, page, c);
    await copyFirst();
    const next = pictures.length ? withOldPage(library, doc ?? library.readNote(c.noteId).doc, pictures) : doc;
    if (library.bringInk(c, next, result)) return;
  }
  throw new Error('The note is being written in');
}

type Shot = Awaited<ReturnType<PageOfOld['pictures']>>[number];
async function find(
  library: Library,
  page: PageOfOld,
  c: InkCase,
): Promise<{ doc: NoteDoc | null; result: Omit<InkResult, 'noteId' | 'before'>; pictures: Shot[] }> {
  const ink = JSON.parse(c.ink) as OldRecord;
  const strokes = strokesOf(ink);
  const given = Array.isArray(ink.strokes) ? ink.strokes.length : 0;
  const none = { lines: 0, kept: 0, pictured: 0, fit: null };
  const base = { touched: c.touched, strokes: strokes.length, unread: given - strokes.length };
  if (!strokes.length) return { doc: c.doc, result: { how: 'none', ...base, ...none }, pictures: [] };

  const note = JSON.parse(c.note) as OldNote;
  const placed = await page.place(jobOf(library, c, note, ink, strokes));
  const { doc, ...fit } = placed;
  const sure = fit.sure && doc !== null && !c.touched;
  // Strokes without a place, as on words written as code, are shown too.
  const pictures = sure && !placed.unplaced ? [] : await page.pictures(!sure);
  const how = sure ? { how: 'real' as const, lines: placed.formatted, kept: placed.drawn } : { how: 'shown' as const };
  const pictured = sure ? placed.unplaced : strokes.length;
  return {
    doc: sure ? doc : c.doc,
    result: { ...none, ...base, ...how, pictured, fit },
    pictures,
  };
}

function jobOf(
  library: Library,
  c: InkCase,
  note: OldNote,
  ink: OldRecord,
  strokes: OldPageJob['strokes'],
): OldPageJob {
  let { doc } = c;
  if (!doc) {
    // Changed here since: the page the pen was used on is made from the old words.
    const files = library.broughtFiles();
    const help = {
      resolveNote: () => c.noteId,
      file: (old: string) => files.get(old.toLowerCase()) ?? null,
      ink: () => null,
    };
    ({ doc } = turnNote(note, help));
  }
  const width = Number(ink.width);
  const size = Number(note.textSize);
  return {
    doc,
    title: text(note.title),
    width: width >= 200 && width <= 6000 ? width : 760,
    a4: note.pageSize === 'a4' || width === 794,
    font: FONTS[text(note.fontStyle)] ?? null,
    size: size >= 8 && size <= 40 ? size : null,
    strokes,
    sizes: library.pictureSizes(doc),
  };
}

/** The note with a hidden answer at its end that holds the pictures of the old page. */
function withOldPage(library: Library, doc: NoteDoc, shots: Shot[]): NoteDoc {
  const pictures = shots.map(({ bytes, width, height }): DocNode => {
    const { id } = library.addFile(bytes, { kind: 'picture', mime: 'image/png', name: 'Old page', width, height });
    return { type: 'paragraph', content: [{ type: 'picture', attrs: { id } }] };
  });
  const answer: DocNode = {
    type: 'details',
    attrs: { bid: OLD_PAGE },
    content: [
      { type: 'detailsSummary', content: [{ type: 'text', text: OLD_PAGE_WORDS }] },
      { type: 'detailsContent', content: pictures },
    ],
  };
  const there = doc.content.findIndex((n) => n.type === 'details' && n.attrs?.bid === OLD_PAGE);
  const content = there < 0 ? [...doc.content, answer] : doc.content.map((n, i) => (i === there ? answer : n));
  return { ...doc, content };
}
