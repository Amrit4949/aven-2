/* Files coming in, as the window sees it: what would come, then how far it is, then what came. The window never
   hears where the files are. */

import { create } from 'zustand';
import type { ImportLook, ImportReport } from '../../shared/import/types';
import { PLAIN } from '../../shared/trouble';
import { importing, useApp } from '../state/app';
import { ask } from '../state/ask';
import { flushAll } from '../state/savers';
import { asTrouble } from '../state/trouble';
import type { Destination } from '../ui/pickers';

export type Phase =
  | { at: 'looking'; done: number; total: number }
  | { at: 'ready'; look: ImportLook }
  | { at: 'going'; done: number; total: number; notes: number; stopping: boolean }
  | { at: 'report'; report: ImportReport }
  | { at: 'wrong'; text: string };

interface Run {
  phase: Phase;
  /** The notebook for loose files. */
  into: Destination;
  again: boolean;
  setInto: (into: Destination) => void;
  setAgain: (again: boolean) => void;
  pick: (kind: 'files' | 'folder') => Promise<void>;
  drop: (files: File[]) => Promise<void>;
  /** Looks at what waits, and shows it. */
  open: () => Promise<void>;
  bring: () => Promise<void>;
  stop: () => void;
  close: () => void;
}

const wrong = (e: unknown) => `That did not work: ${PLAIN[asTrouble(e).why]}.`;

export const useFilesIn = create<Run>((set, get) => {
  const app = () => useApp.getState();
  importing.tell = (news) => {
    const { phase } = get();
    if (news.phase === 'look' && phase.at === 'looking')
      set({ phase: { at: 'looking', done: news.done, total: news.total } });
    if (news.phase === 'bring' && phase.at === 'going')
      set({ phase: { ...phase, done: news.done, total: news.total, notes: news.notes } });
  };
  importing.opened = () => void get().open();
  /** Of several looks asked for, only the last one's answer counts. */
  let asked = 0;
  return {
    phase: { at: 'looking', done: 0, total: 0 },
    into: { id: 'inbox' },
    again: false,
    setInto: (into) => set({ into }),
    setAgain: (again) => set({ again }),
    pick: async (kind) => {
      if (get().phase.at === 'going') return app().set({ dialog: 'files' });
      if (await ask('import.pick', kind)) await get().open();
    },
    drop: async (files) => {
      if (get().phase.at === 'going') return app().set({ dialog: 'files' });
      if (await window.aven.bringFiles(files)) await get().open();
    },
    open: async () => {
      // One run at a time: what is offered while one goes on waits for it.
      const { phase } = get();
      if (phase.at === 'going') return app().set({ dialog: 'files' });
      const { place } = app().spot;
      const book = place.view === 'notes' ? place.where.notebookId : undefined;
      set({ phase: { at: 'looking', done: 0, total: 0 }, into: { id: book ?? 'inbox' }, again: false });
      app().set({ dialog: 'files' });
      const mine = (asked += 1);
      try {
        const look = await ask('import.look');
        if (!look || mine !== asked || app().dialog !== 'files') return;
        set({ phase: { at: 'ready', look } });
      } catch (e) {
        if (mine === asked) set({ phase: { at: 'wrong', text: wrong(e) } });
      }
    },
    bring: async () => {
      const { into, again } = get();
      await flushAll();
      set({ phase: { at: 'going', done: 0, total: 0, notes: 0, stopping: false } });
      try {
        const done = await ask('import.bring', { into, again });
        if (done.report) set({ phase: { at: 'report', report: done.report } });
        else set({ phase: { at: 'wrong', text: done.ok ? '' : `Bringing in stopped. Try again.` } });
      } catch (e) {
        set({ phase: { at: 'wrong', text: wrong(e) } });
      }
      await app().refresh();
      const stopped = get().phase.at === 'report' && (get().phase as { report: { stopped: boolean } }).report.stopped;
      // Files that Windows gave while this ran are looked at next.
      if (!stopped && (await ask('import.waiting'))) return void get().open();
      if (app().dialog !== 'files') app().set({ toast: { text: 'Bringing in has ended.' } });
    },
    stop: () => {
      const { phase } = get();
      if (phase.at === 'going') set({ phase: { ...phase, stopping: true } });
      void ask('import.stop');
    },
    close: () => {
      const { phase } = get();
      // Closing while it goes on leaves it going; before that, nothing was written and nothing is.
      if (phase.at !== 'going') void ask('import.leave');
      app().set({ dialog: null });
    },
  };
});
