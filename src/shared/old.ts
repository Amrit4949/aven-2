/* Bringing in the old Aven's notes, as both sides of the door know it. */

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
  why: 'differs' | 'missing' | 'beside' | 'cut' | 'trashed' | 'plain';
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
    /** Here already. */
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

/** The report as it can be sent to whoever helps: numbers and names of fields, no title and no word of a note. */
export function reportText(r: BroughtIn): string {
  const say = (part: object) =>
    Object.entries(part)
      .filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
  const why = (w: WorthALook['why']) => r.look.filter((l) => l.why === w).length;
  return [
    'Aven: report of bringing in the old notes (numbers only)',
    `day: ${new Date(r.at).toISOString().slice(0, 10)}, from: ${r.from}, seconds: ${r.seconds}, stopped: ${r.stopped ? 'yes' : 'no'}`,
    `in the old library: ${say(r.old)}`,
    `notes: ${say(r.notes)}`,
    `files: ${say(r.files)}, that no note mentions: documents ${r.documents.length}, others ${r.loose}`,
    `comments: ${say(r.comments)}`,
    `also: ${say({ versions: r.versions, notebooks: r.notebooks, spaces: r.spaces, tasks: r.tasks, searches: r.searches, pads: r.pads })}`,
    `worth a look: ${say({ differs: why('differs'), missing: why('missing'), beside: why('beside'), cut: why('cut'), trashed: why('trashed'), plain: why('plain') })}`,
    `fields not known: ${r.unknown.join(', ') || 'none'}`,
    `the old library is as it was: ${r.unchanged ? 'yes' : 'NO'}`,
  ].join('\n');
}
