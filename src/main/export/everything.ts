/* "Everything": the layout of the Drive copy, into a new folder, so that "Bring back" takes it. The Drive copy's own
   writer makes it, but from a snapshot of the library in a folder of its own, so that the library itself is only
   read: what the writer notes down (`copied`, `outbox`) goes into the snapshot. The pictures and files are read from
   the library where they lie. */

import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Copy } from '../drive/copy';
import { RealDisk, type Disk } from '../drive/disk';
import { ABOUT, aboutText } from '../drive/folder';
import { OWN, roomIn } from '../drive/names';
import { Library } from '../library/library';
import { copyAs, copyName } from '../library/safety';
import type { CopyDoing } from '../../shared/drive';
import { dayOf } from '../../shared/text/days';
import { newFolder, Stopped, TooDeep } from './markdown';

export const EVERYTHING = 'Everything from Aven';
const README = [
  'This folder holds all your notes, as Aven exported them on one day.',
  '',
  'Each notebook is a folder and each note is a file ending in .md. Any program that shows text can open it.',
  'Pictures, recordings and files are in _aven/files.',
  '',
  'To put them back: in Aven, open Settings, Drive copy, "Bring back", and choose this folder.',
  'Please leave the folder _aven as it is. It holds each note exactly, with all that a text file cannot show.',
  '',
].join('\r\n');

export interface EverythingJob {
  library: Library;
  /** The folder that was chosen. */
  folder: string;
  /** A folder of Aven's own for the snapshot. It is removed when the export ends. */
  work: string;
  computer: string;
  stopped: () => boolean;
  tell: (done: number, total: number) => void;
  failed: (error: unknown) => void;
  now?: number;
  disk?: Disk;
}
export interface EverythingDone {
  name: string;
  notes: number;
  missing: number;
}
/** It could not all be written: what is there stays, in a folder whose name says it is not finished. */
export class NotAll extends Error {
  constructor(readonly doing: CopyDoing) {
    super(doing);
  }
}

const breathe = () =>
  new Promise<void>((done) => {
    setImmediate(done);
  });

export async function exportEverything(job: EverythingJob): Promise<EverythingDone> {
  const now = job.now ?? Date.now();
  const disk = job.disk ?? new RealDisk();
  const name = `${EVERYTHING} ${dayOf(now)}`;
  // Room for the names of the notes in a folder whose name may still get " (not finished)".
  if (!roomIn(path.join(job.folder, `${name} (not finished)`))) throw new TooDeep();
  let snapshot: Library | null = null;
  try {
    const backups = path.join(job.work, 'backups');
    await mkdir(backups, { recursive: true });
    // The copy of the whole library, taken and checked in one moment: all that follows is of that moment.
    const copy = await copyAs(job.library.db, path.join(backups, copyName(now)));
    await copyFile(copy, path.join(job.work, 'library.db'));
    if (job.stopped()) throw new Stopped(null);
    snapshot = new Library(job.work, { files: job.library.files });
    const total = snapshot.noteIds().length;

    const begun = await newFolder(job.folder, `${name} (not finished)`);
    const root = path.join(job.folder, begun);
    await disk.mkdir(path.join(root, OWN));
    const about = await disk.write(path.join(root, ABOUT), aboutText(snapshot.libraryId(), job.computer, now));
    snapshot.startCopy();
    snapshot.written('own', 'about', ABOUT, about);
    const library = snapshot;
    let last = 0;
    job.tell(0, total);
    const round = await new Copy(library, root, {
      disk,
      stopped: job.stopped,
      rest: async () => {
        if (Date.now() - last > 50) {
          last = Date.now();
          job.tell(Math.max(0, total - library.outboxCount()), total);
        }
        await breathe();
      },
      waits: [500, 2000],
      now: () => now,
      computer: job.computer,
      begun: () => undefined,
      failed: job.failed,
      readme: README,
    }).round();
    if (job.stopped()) throw new Stopped(begun);
    if (round.doing !== 'copied') throw new NotAll(round.doing);
    job.tell(total, total);
    const final = await freeName(job.folder, name);
    await rename(root, path.join(job.folder, final));
    return { name: final, notes: total, missing: round.missing };
  } finally {
    snapshot?.close();
    // Only the snapshot: the library's files are not in it.
    await rm(job.work, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
  }
}

/** A name that nothing in the folder has, for the finished export. */
async function freeName(folder: string, wanted: string): Promise<string> {
  for (let n = 1; n < 1000; n += 1) {
    const name = n === 1 ? wanted : `${wanted} (${n})`;
    const there = await stat(path.join(folder, name)).catch(() => null);
    if (!there) return name;
  }
  throw new Error('No name is free');
}
