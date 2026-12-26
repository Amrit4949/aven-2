/* What the window and the main process tell each other about recordings. */

export type BeginResult = { ok: true; id: string } | { ok: false; why: 'denied' | 'full' | 'busy' | 'other' };
/** What became of one piece of sound. */
export type AddResult = 'ok' | 'full' | 'failed';
/** A recording that is in the library and waits to stand in its note. */
export interface KeptRecording {
  fileId: string;
  name: string;
  noteId: string;
  notebookId: string;
}
export type KeepResult = { ok: true; recording: KeptRecording } | { ok: false; why: 'empty' | 'full' | 'other' };
/** A recording that was not finished when Aven last stopped. */
export interface LeftRecording {
  id: string;
  noteId: string;
  notebookId: string;
  name: string;
  startedAt: number;
}

export const RECORDING_TYPE = 'audio/webm';
/** Bits a second: about 14 MB an hour. */
export const BITS = 32_000;
