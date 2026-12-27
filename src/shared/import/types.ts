/* Files and web pages coming in: what the window, the main process and the reading page tell each other.
   A file that is brought in is only read. What comes of it is only added. */

import type { Why } from '../api';
import type { DocNode } from '../doc/types';

export type FileKind = 'markdown' | 'text' | 'html' | 'enex' | 'picture' | 'sound' | 'document';

/** The endings that can be brought in, and what each is read as. Windows offers Aven for these (installer.nsh). */
export const KINDS: Record<string, FileKind> = {
  md: 'markdown',
  markdown: 'markdown',
  txt: 'text',
  text: 'text',
  html: 'html',
  htm: 'html',
  enex: 'enex',
  png: 'picture',
  jpg: 'picture',
  jpeg: 'picture',
  gif: 'picture',
  webp: 'picture',
  bmp: 'picture',
  svg: 'picture',
  pdf: 'document',
  webm: 'sound',
  mp3: 'sound',
  m4a: 'sound',
  wav: 'sound',
  ogg: 'sound',
  opus: 'sound',
  aac: 'sound',
};

export const endingOf = (name: string): string => /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
export const kindOfName = (name: string): FileKind | null => KINDS[endingOf(name)] ?? null;
/** "Title" of "C:\notes\Title.md". */
export const stemOf = (name: string): string =>
  (name.split(/[\\/]/).pop() ?? '').replace(/\.[^.]+$/, '').trim() || 'Untitled';

/** The largest file of words that is read as one note. */
export const MAX_WORDS_FILE = 8 * 1024 * 1024;
/** The largest text of one note inside an exported-notes file. */
export const MAX_NOTE_TEXT = 8 * 1024 * 1024;

// ---- what the reading page answers -------------------------------------------------------------

/** Something the note names that lies beside its file: a picture, a file, another note. */
export interface Ref {
  /** As the file says it: a path beside it, or a "data:" address. */
  target: string;
  /** The words of the link, or the words under the picture. */
  label: string;
  image: boolean;
}

/** One note as it was read, before anything it names was looked for. In its blocks a picture whose `src` is
    "aven-ref:<n>" stands for `refs[n]`, and one whose `src` is "aven-media:<md5>" for a resource of an
    exported-notes file. */
export interface Incoming {
  title: string;
  blocks: DocNode[];
  refs: Ref[];
  tags: string[];
  createdAt: number | null;
  updatedAt: number | null;
  /** Where it was found on the web, if the file says so. */
  url: string | null;
  clip: boolean;
  pinned: boolean;
  trashed: boolean;
  /** What the file says that could not be understood. */
  troubles: Trouble[];
}

/** What could not be read, in the few ways there are. The words for each are in `TROUBLE_SAYS`. */
export type Trouble =
  | 'cannot-read'
  | 'empty'
  | 'too-large'
  | 'not-text'
  | 'letters'
  | 'date'
  | 'cut'
  | 'resource'
  | 'no-picture'
  | 'no-file'
  | 'locked'
  | 'plain'
  | 'unknown-kind'
  | 'part'
  | 'too-many'
  | 'too-deep';

export const TROUBLE_SAYS: Record<Trouble, string> = {
  'cannot-read': 'could not be read',
  empty: 'is empty',
  'too-large': 'is too large',
  'not-text': 'holds no text that can be read',
  letters: 'has letters that could not be read',
  date: 'has a date that could not be read',
  cut: 'is cut off: what could be read came in',
  resource: 'has a file in it that is damaged',
  'no-picture': 'names a picture that is not there',
  'no-file': 'names a file that is not there',
  locked: 'has a locked part, which cannot be read',
  plain: 'came as plain text, because its shape could not be kept',
  'unknown-kind': 'is of a kind that cannot be brought in',
  part: 'has a part that Aven does not know: its words stand at the end of the note',
  'too-many': 'holds too many files: what is beyond 20,000 is left out',
  'too-deep': 'lies too deep inside other folders, and is left out',
};

/** A file or note that is worth a look, and why. */
export interface Problem {
  /** The name of the file, or the title of the note in it. Shown in the window only. */
  name: string;
  what: Trouble;
}

// ---- what the window hears ----------------------------------------------------------------------

/** What would come in, before anything is written. */
export interface ImportLook {
  notes: number;
  pictures: number;
  files: number;
  /** Folders that become notebooks, by name. */
  folders: string[];
  /** Notes that were brought in before and are not brought again unless asked. */
  already: number;
  problems: Problem[];
  /** So many more than are listed. */
  more: number;
  /** One file or folder is named; else how many were chosen. */
  from: string;
  stopped: boolean;
}

export interface ImportAsk {
  /** The notebook for loose files: its id, or the name of a new one. */
  into: { id: string } | { name: string };
  /** Bring in also what was brought in before. */
  again: boolean;
}

export interface ImportReport {
  notes: number;
  pictures: number;
  files: number;
  already: number;
  /** Notes that were in the trash there, and are in the trash here. */
  trashed: number;
  notebooks: string[];
  problems: Problem[];
  /** So many more than are listed. */
  more: number;
  stopped: boolean;
  /** The first note that came in, to open it. */
  first: string | null;
}

export type ImportOutcome =
  { ok: true; report: ImportReport } | { ok: false; why: Why | 'nothing'; report: ImportReport | null };
