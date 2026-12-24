/* The old library as every reader gives it, and careful ways to read a record. Its fields are what the
   old app wrote over the years: any of them may be missing or of another kind than expected. */

import type { OldLook } from '../../shared/old';

export type OldRecord = Record<string, unknown>;
export type OldNote = OldRecord & { id: string };
export type OldNotebook = OldRecord & { id: string };
export type OldTask = OldRecord & { id: string };
export interface OldFile {
  facts: OldRecord;
  bytes: Uint8Array | null;
}

export interface OldLibrary {
  /** The records as they were, without pictures. */
  notes: OldNote[];
  notebooks: OldNotebook[];
  tasks: OldTask[];
  meta: OldRecord;
  /** Ids of everything beside the notes: pictures, recordings, ink, older texts. */
  attachments: string[];
  one: (id: string) => Promise<OldFile | null>;
  /** Whether the old library is as it was when it was opened. */
  unchanged: () => Promise<boolean>;
  /** Also removes the work folder. */
  close: () => Promise<void>;
  /** Notes whose text is not as long as the file itself says. Only the copy in Drive knows this. */
  cut?: Set<string>;
}

/** Why an old library cannot be read now. */
export class CannotRead extends Error {
  constructor(
    readonly why: Extract<OldLook, { ok: false }>['why'],
    readonly need?: number,
  ) {
    super(why);
  }
}

export const text = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
export const list = (v: unknown): OldRecord[] =>
  Array.isArray(v) ? v.filter((x): x is OldRecord => typeof x === 'object' && x !== null) : [];
export const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
/** A moment in whole milliseconds, or null. The old app wrote numbers, its Drive files wrote dates. */
export function time(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : v instanceof Date ? v.getTime() : NaN;
  return Math.abs(n) <= 8.64e15 ? Math.round(n) : null; // beyond that there are no dates
}
/** A day as this computer's clock shows it, from "2026-12-24", a date with a time, or a number. */
export function day(v: unknown): string | null {
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)) return v;
  const at = time(v);
  if (at === null || !at) return null;
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export const INK = 'ink:';
export const REVISIONS = 'rev:';
const SAMPLE_TASKS = new Set(['t-consent', 't-draft', 't-lab']);
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-/i;

/** A note that the old app made itself at its first start: `n-welcome`. */
export const isSample = (n: OldNote): boolean => n.id.startsWith('n-') && !UUID.test(n.id);
export const isSampleTask = (t: OldTask): boolean => SAMPLE_TASKS.has(t.id);

/** The old texts kept for a note. */
export const revisionsOf = (facts: OldRecord | null | undefined): OldRecord[] =>
  list(facts?.list).filter((r) => typeof r.body === 'string' || typeof r.title === 'string');

/** A note with nothing in it. Text that was there once counts as something. */
export function isEmpty(n: OldNote, withInk: boolean, revisions: OldRecord[]): boolean {
  if (withInk || text(n.title).trim() || text(n.body).trim()) return false;
  if (list(n.boxes).length || list(n.recordings).length || list(n.comments).length) return false;
  return !revisions.some((r) => text(r.body).trim() || text(r.title).trim());
}

/** What a person would call the words of a record: when only something else changed, no text is replaced. */
export function wordsOf(record: string): string {
  const n = JSON.parse(record) as OldRecord;
  const boxes = list(n.boxes).map((b) => [text(b.title), text(b.body)]);
  return JSON.stringify([text(n.title), text(n.body), boxes, list(n.recordings).map((r) => text(r.id))]);
}

const KNOWN: Record<string, string[]> = {
  note: 'id title body boxes notebookId tags kind captureMeta pinned deleted createdAt updatedAt recordings comments pageSize pageStyle fontStyle textSize mainX mainY'.split(
    ' ',
  ),
  box: ['id', 'title', 'body', 'x', 'y', 'width'],
  recording: ['id', 'mime', 'duration', 'size', 'createdAt', 'name'],
  comment: ['id', 'quote', 'text', 'author', 'createdAt'],
  notebook: ['id', 'name', 'createdAt', 'updatedAt'],
  task: ['id', 'text', 'done', 'noteId', 'createdAt', 'doneAt', 'dueDate'],
  picture: ['id', 'mime', 'width', 'height', 'bytes', 'size', 'createdAt', 'name', 'ocr'],
  audio: ['id', 'kind', 'mime', 'bytes', 'size', 'duration', 'createdAt', 'name'],
  document: ['id', 'kind', 'mime', 'bytes', 'name', 'size', 'createdAt'],
  drawing: ['id', 'kind', 'width', 'height', 'strokes', 'points', 'createdAt', 'updatedAt', 'hidden'],
  pageInk: ['id', 'kind', 'noteId', 'version', 'width', 'height', 'strokes', 'points', 'updatedAt', 'geometry'],
  revisions: ['id', 'kind', 'noteId', 'list'],
  meta: 'scratchpads savedSearches notebookOrder spaces homeLayout railHidden railSectionOrder seeded'.split(' '),
};
/** Collects the names of fields that are not in the list above. Only names that look like names: a key
    that someone's words were used for must not get into the report. */
export class Unknown {
  readonly names = new Set<string>();
  see(what: string, record: OldRecord): void {
    const known = KNOWN[what];
    for (const key of Object.keys(record)) {
      if (known?.includes(key)) continue;
      this.names.add(/^[A-Za-z_][A-Za-z0-9_.]{0,30}$/.test(key) ? `${what}.${key}` : `${what}.(another)`);
    }
    if (!known) this.names.add(/^[A-Za-z]{1,20}$/.test(what) ? `kind ${what}` : 'kind (another)');
  }
}
