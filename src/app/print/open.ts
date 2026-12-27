/* What opens the print dialog: of one note, or of a notebook with its notes in the order of the list. */

import { useApp } from '../state/app';
import { library } from '../state/library';
import { useRun } from './run';

export const printNote = (id: string): void => void useRun.getState().open([id]);

export async function printNotebook(notebookId: string): Promise<void> {
  const ids = await library.listIds({ notebookId }, useApp.getState().sort);
  if (ids.length) return void useRun.getState().open(ids);
  useApp.getState().set({ toast: { text: 'This notebook has no notes to print.' } });
}

/** Ctrl+P: the open note, else the notebook that is shown. */
export function printShown(): void {
  const { spot } = useApp.getState();
  if (spot.noteId) return printNote(spot.noteId);
  if (spot.place.view === 'notes' && spot.place.where.notebookId) void printNotebook(spot.place.where.notebookId);
}
