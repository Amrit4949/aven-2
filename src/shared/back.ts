/* Bringing notes back from the Drive copy, as both sides of the door know it. */

/** What there is to be said of the older texts. They are only in the copy of the whole library that is written once a
    week, and that one is taken only by a library that is new and empty.
    `offered`: it is there and whole. `used`: this library is in use. `none`: the folder holds none. `later`: a later
    Aven made it. `unread`: it cannot be read now. */
export type HistoryThere = 'offered' | 'used' | 'none' | 'damaged' | 'later' | 'unread';

export type BackLook =
  | {
      ok: true;
      notes: number;
      notebooks: number;
      files: number;
      /** The computer that wrote it, and when. */
      computer: string | null;
      writtenAt: string | null;
      /** This library is new and empty: all comes back just as it was. */
      fresh: boolean;
      history: HistoryThere;
      /** The day of that copy of the library. */
      day: string | null;
    }
  | {
      ok: false;
      /** `none`: no copy is in this folder. `old`: it is the old Aven's. `later`: a later Aven wrote it. `unread`: it is
          there and cannot be read now. */
      why: 'none' | 'old' | 'later' | 'unread' | 'empty' | 'cancelled';
    };

/** `found`: in Google Drive on this computer. `own`: where this library's own copy lies. `chosen`: the folder that was
    chosen for the copy and holds another library. `ask`: the system's dialog. */
export type BackFrom = 'found' | 'own' | 'chosen' | 'ask';

export interface BackAsk {
  /** The older texts too, if they were offered. */
  history: boolean;
}
/** One note that is worth a look. The report holds no title: the window asks for it by id. */
export interface BackRow {
  noteId: string;
  /** `newer`: the text of the copy took the place of the one here. `older`: it is in the history of the note. `trashed`:
      it is in the trash here and got a newer text. `missing`: pictures of it are not in the copy or could not be read. */
  why: 'newer' | 'older' | 'trashed' | 'missing';
  n?: number;
}
/** What came of it. Kept as the setting `broughtBack`. */
export interface BroughtBack {
  at: number;
  seconds: number;
  stopped: boolean;
  /** How many notes and files the folder holds. */
  there: { notes: number; files: number };
  notes: {
    added: number;
    newer: number;
    older: number;
    same: number;
    /** Read again here, and the same as there in every letter. */
    checked: number;
    /** Could not be read now: only in the cloud, or held by another program. */
    unread: number;
    /** Not a whole note: changed or cut off by someone. */
    damaged: number;
  };
  files: { added: number; missing: number; unread: number; damaged: number };
  notebooks: number;
  spaces: number;
  tasks: number;
  pads: number;
  /** Older texts and old records. */
  versions: number;
  records: number;
  history: HistoryThere | 'taken' | 'left';
  /** The list of notebooks, spaces, tasks and settings could not be read now, or is not whole. */
  places: 'read' | 'unread' | 'damaged';
  look: BackRow[];
}

/** How much of the copy could not be read now, and can come another time. */
export const unreadIn = (r: BroughtBack): number =>
  r.notes.unread + r.files.unread + Number(r.places === 'unread') + Number(r.history === 'unread');
/** How much came, or was changed here. */
export const cameIn = (r: BroughtBack): number => r.notes.added + r.notes.newer + r.notes.older;

/** The report as it can be sent to whoever helps: numbers and fixed words. */
export function backText(r: BroughtBack): string {
  const say = (part: object) =>
    Object.entries(part)
      .map(([k, v]) => `${k} ${String(v)}`)
      .join(', ');
  const why = (w: BackRow['why']) => r.look.filter((l) => l.why === w).length;
  const { notebooks, spaces, tasks, pads, versions, records } = r;
  return [
    'Aven: report of bringing notes back from the Drive copy (numbers only)',
    `day: ${new Date(r.at).toISOString().slice(0, 10)}, seconds: ${r.seconds}, stopped: ${r.stopped ? 'yes' : 'no'}`,
    `in the folder: ${say(r.there)}`,
    `notes: ${say(r.notes)}`,
    `files: ${say(r.files)}`,
    `also: ${say({ notebooks, spaces, tasks, pads, versions, records })}`,
    `older texts: ${r.history}, places: ${r.places}`,
    `worth a look: ${say({ newer: why('newer'), older: why('older'), trashed: why('trashed'), missing: why('missing') })}`,
  ].join('\n');
}
