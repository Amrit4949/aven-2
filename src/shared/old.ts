/* Bringing in the old Aven's notes, as both sides of the door know it. */

import type { Placing } from './ink/oldPage';

/** Where old notes are read from: the old app's own folder, its copy in Drive, or its export file. */
export type OldFrom = 'here' | 'drive' | 'file';

/** What was found, or why it cannot be read now. */
export type OldLook =
  | {
      ok: true;
      from: OldFrom;
      notes: number;
      notebooks: number;
      files: number;
      withInk: number;
      empty: number;
      samples: number;
      inTrash: number;
      /** How many of the notes are here already and have not changed. */
      here: number;
    }
  | {
      ok: false;
      /** none: there is no old library. lost: its folder is there and the library is not in it. open: the old
          Aven holds it. barred: it may not be read. empty: it can be read, and there is no note in it. */
      why: 'none' | 'lost' | 'open' | 'barred' | 'room' | 'unreadable' | 'empty' | 'cancelled';
      need?: number;
    };

export interface LeaveOut {
  empty: boolean;
  samples: boolean;
}

/** One note that is worth a look, and why. The report holds no title: the window asks for it by id. */
export interface WorthALook {
  noteId: string;
  why: 'differs' | 'missing' | 'beside' | 'cut' | 'trashed' | 'plain' | 'older';
  /** How many pictures are missing. */
  n?: number;
}

/** What came of it. Kept as the setting `broughtIn`. */
export interface BroughtIn {
  at: number;
  from: OldFrom;
  seconds: number;
  /** The person pressed Stop. Everything that came until then is here, and the rest can follow. */
  stopped: boolean;
  /** What there is in the old library. */
  old: {
    notes: number;
    inTrash: number;
    notebooks: number;
    spaces: number;
    tasks: number;
    searches: number;
    pads: number;
    pictures: number;
    recordings: number;
    documents: number;
    drawings: number;
    withInk: number;
    comments: number;
    versions: number;
  };
  notes: {
    added: number;
    /** Changed in the old Aven since the last time, and not here: the new text went over the older one. */
    renewed: number;
    /** Changed there and here: the old one stands beside it. */
    beside: number;
    /** Here already, or behind the text that is here: then only its History has the older one. */
    here: number;
    empty: number;
    samples: number;
    /** Those of the samples that are in the trash now. */
    samplesTrashed: number;
    /** Read again and the same, letter by letter. */
    checked: number;
    /** Read again, and not letter by letter the same. */
    differ: number;
    /** Could not be written at all. The old record is not lost: it stays in the old library. */
    failed: number;
  };
  files: { added: number; missing: number; unread: number };
  comments: { added: number; unplaced: number };
  versions: number;
  notebooks: number;
  spaces: number;
  tasks: number;
  searches: number;
  pads: number;
  /** Documents that no note mentions, by name. They are kept in the library. */
  documents: string[];
  /** Pictures and recordings that no note mentions. They are kept too. */
  loose: number;
  /** Names of fields that this Aven does not know, never what is in them. */
  unknown: string[];
  look: WorthALook[];
  /** The old library was the same after as before. */
  unchanged: boolean;
}

/** The id of the hidden answer that holds the pictures of the old page. A note has at most one. */
export const OLD_PAGE = 'old-page';

/** What became of the pen marks of one note, in numbers. */
export interface InkResult {
  noteId: string;
  /** real: the marks stand on their words. shown: they could not be placed surely, or the note was changed here
      since, and it has pictures of the old page. none: there is no stroke in the record. */
  how: 'real' | 'shown' | 'none';
  touched: boolean;
  strokes: number;
  /** Underlines, highlights, rings and lines through words. */
  lines: number;
  /** Drawings that hang on a word or on a picture. */
  kept: number;
  /** Shown as part of a picture of the old page. */
  pictured: number;
  /** Could not be read in the old record. */
  unread: number;
  /** Which layout fitted, and how well; null if there was nothing to place. */
  fit: Placing | null;
  /** The older text that is the note without these marks. */
  before: number | null;
}
/** The setting `oldInk`: by the old id of the note. */
export interface OldInkReport {
  at: number;
  notes: Record<string, InkResult>;
}
/** What came of one run. Those that failed wait for the next time. */
export interface InkDone {
  done: number;
  failed: number;
  stopped: boolean;
}
export interface InkSum {
  notes: number;
  lines: number;
  kept: number;
  /** Marks of the other notes that are shown on a picture, because it is not sure where they belong. */
  doubtful: number;
  /** Notes that show their marks as pictures only. */
  shown: string[];
  unread: number;
}
export function sumOfInk(r: OldInkReport | null | undefined): InkSum {
  const all = Object.values(r?.notes ?? {}).filter((n) => n.how !== 'none' || n.unread);
  const add = (of: 'lines' | 'kept' | 'unread') => all.reduce((sum, n) => sum + n[of], 0);
  return {
    notes: all.length,
    lines: add('lines'),
    kept: add('kept'),
    unread: add('unread'),
    doubtful: all.reduce((sum, n) => sum + (n.how === 'real' ? n.pictured : 0), 0),
    shown: all.filter((n) => n.how === 'shown').map((n) => n.noteId),
  };
}

/** What became of one note's marks, in numbers only. */
export function inkNumbers(n: InkResult): string {
  const { fit } = n;
  const two = (x: number) => Math.round(x * 100) / 100;
  return [
    `${n.how}${n.touched ? ' (changed here)' : ''}, strokes ${n.strokes}, lines ${n.lines}, kept ${n.kept}, pictured ${n.pictured}, unread ${n.unread}`,
    fit &&
      `${fit.age}, ${fit.sure ? 'sure' : 'not sure'}, score ${two(fit.score)}, lines ${fit.smart}, on words ${fit.placed}, certain ${fit.told}, moved ${fit.from} to ${fit.to}, pictures missing ${fit.missing}, of no known size ${fit.unsized}`,
  ]
    .filter(Boolean)
    .join('; ');
}

/** The report as it can be sent to whoever helps: numbers and names of fields, no title and no word of a note. */
export function reportText(r: BroughtIn, ink?: OldInkReport | null): string {
  const say = (part: object) =>
    Object.entries(part)
      .filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
  const marks = Object.values(ink?.notes ?? {}).map((n, i) => `  ${i + 1}: ${inkNumbers(n)}`);
  const why = (w: WorthALook['why']) => r.look.filter((l) => l.why === w).length;
  return [
    'Aven: report of bringing in the old notes (numbers only)',
    `day: ${new Date(r.at).toISOString().slice(0, 10)}, from: ${r.from}, seconds: ${r.seconds}, stopped: ${r.stopped ? 'yes' : 'no'}`,
    `in the old library: ${say(r.old)}`,
    `notes: ${say(r.notes)}`,
    `files: ${say(r.files)}, that no note mentions: documents ${r.documents.length}, others ${r.loose}`,
    `comments: ${say(r.comments)}`,
    `also: ${say({ versions: r.versions, notebooks: r.notebooks, spaces: r.spaces, tasks: r.tasks, searches: r.searches, pads: r.pads })}`,
    `worth a look: ${say({ differs: why('differs'), missing: why('missing'), beside: why('beside'), cut: why('cut'), trashed: why('trashed'), plain: why('plain'), older: why('older') })}`,
    `fields not known: ${r.unknown.join(', ') || 'none'}`,
    `the old library is as it was: ${r.unchanged ? 'yes' : 'NO'}`,
    `pen marks, note by note: ${marks.length || 'none placed yet'}`,
    ...marks,
  ].join('\n');
}
