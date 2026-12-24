/* What the main process and the hidden old page (src/old-page) tell each other. */

import type { NoteDoc } from '../doc/types';
import type { OldStroke } from '../legacy/strokes';

/** The three ways the old app laid a note out: see src/old-page/sheet.css. */
export const AGES = ['classic', 'clean', 'autumn'] as const;
export type Age = (typeof AGES)[number];

export interface OldPageJob {
  doc: NoteDoc;
  title: string;
  /** How wide the sheet was, in px, and whether it was the A4 one. */
  width: number;
  a4: boolean;
  /** The note's own font and text size, where it had one. */
  font: string | null;
  size: number | null;
  strokes: OldStroke[];
  /** Pictures by the id they have in the note, and how big each is. Those that are not here get their old size. */
  sizes: Record<string, { width: number; height: number }>;
}

/** Numbers only: they may be printed, and hold nothing of the note. */
export interface Placing {
  age: Age;
  sure: boolean;
  score: number;
  lead: number;
  gain: number;
  placed: number;
  smart: number;
  /** The least and the most that strokes were moved. */
  from: number;
  to: number;
  formatted: number;
  drawn: number;
  unplaced: number;
  /** Pictures of the note that are not here, and how many of them have no known size either. */
  missing: number;
  unsized: number;
  strokes: number;
}
export interface Placed extends Placing {
  /** The note with its marks. Null if it is not sure. */
  doc: NoteDoc | null;
}
/** One part of the page, in px of the window it is shown in. */
export interface Piece {
  width: number;
  height: number;
}

/** What the page answers to, as `oldPage` in its window. */
export interface OldPageCalls {
  place: (job: OldPageJob) => Promise<Placed>;
  /** Draws the strokes on the page as they lay, and answers with the pieces that have some. `all` is false
      when only strokes without a place are wanted. */
  cut: (all: boolean, height: number) => Piece[];
  /** Brings one piece to the top left corner of the window. */
  show: (piece: number) => Promise<void>;
}
