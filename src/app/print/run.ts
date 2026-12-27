/* Printing as the window sees it: what is to be printed, and the job while it goes. It lives beside the dialog, not
   in it: a job goes on when the dialog is closed, and is found again when it is opened. */

import { create } from 'zustand';
import { NO_FOLDER, printOptions, type PrintDone, type PrintOptions } from '../../shared/print';
import { PLAIN } from '../../shared/trouble';
import { printing, useApp } from '../state/app';
import { ask } from '../state/ask';
import { flushAll } from '../state/savers';
import { asTrouble } from '../state/trouble';

interface Run {
  /** The notes of the dialog, in the order of the list. */
  ids: string[];
  /** While a job goes: notes on the pages so far. Then the pages are made. */
  going: { done: number; total: number } | null;
  open: (ids: string[]) => Promise<void>;
  choose: (options: PrintOptions) => void;
  send: (how: 'pdf' | 'paper') => Promise<void>;
  stop: () => void;
}

/** What is said once a job has ended. */
function wordsFor(done: PrintDone): string | null {
  switch (done.how) {
    case 'saved':
      return `Saved as “${done.name}”.`;
    case 'printed':
      return 'Sent to the printer.';
    case 'stopped':
      return 'Stopped. Nothing was written.';
    case 'refused':
      return NO_FOLDER[done.why];
    case 'wrong':
      return `That did not work: ${PLAIN[done.why]}.`;
    case 'cancelled':
      return null;
  }
}

export const useRun = create<Run>((set, get) => {
  printing.tell = (done, total) => {
    if (get().going) set({ going: { done, total } });
  };
  const toast = (text: string) => useApp.getState().set({ toast: { text } });
  return {
    ids: [],
    going: null,
    open: async (ids) => {
      // What was typed a moment ago is on the pages too.
      await flushAll();
      // While a job goes the dialog shows it, not other notes.
      if (!get().going) set({ ids });
      if (get().ids.length) useApp.getState().set({ dialog: 'print' });
    },
    choose: (options) => useApp.getState().setLook({ print: printOptions(options) }),
    send: async (how) => {
      const { ids, going } = get();
      if (going || !ids.length) return;
      await flushAll();
      set({ going: { done: 0, total: ids.length } });
      try {
        const options = printOptions(useApp.getState().look.print);
        const done = await ask(how === 'pdf' ? 'print.pdf' : 'print.paper', ids, options);
        const words = wordsFor(done);
        if (words) toast(words);
        if ((done.how === 'saved' || done.how === 'printed') && useApp.getState().dialog === 'print')
          useApp.getState().set({ dialog: null });
      } catch (e) {
        toast(`That did not work: ${PLAIN[asTrouble(e).why]}.`);
      } finally {
        set({ going: null });
      }
    },
    stop: () => void ask('print.stop'),
  };
});

/** The notes a press means: the open one, else all of the notebook that is shown. */
export function printableNow(): boolean {
  const { spot } = useApp.getState();
  return spot.noteId !== null || (spot.place.view === 'notes' && spot.place.where.notebookId !== undefined);
}
