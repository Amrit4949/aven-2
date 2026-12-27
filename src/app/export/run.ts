/* Getting notes out, as the window sees it. It goes on when its dialog is closed, and says at the end what was
   written. */

import { create } from 'zustand';
import { FOLDER_TOO_DEEP, type ExportDone, type ExportWhat } from '../../shared/export';
import { NO_FOLDER } from '../../shared/print';
import { PLAIN } from '../../shared/trouble';
import { exporting, useApp } from '../state/app';
import { ask } from '../state/ask';
import { flushAll } from '../state/savers';
import { asTrouble } from '../state/trouble';

interface Run {
  going: { done: number; total: number; what: 'markdown' | 'everything' } | null;
  markdown: (what: ExportWhat) => Promise<void>;
  everything: () => Promise<void>;
  stop: () => void;
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

export function exportWords(done: ExportDone): string | null {
  switch (done.how) {
    case 'done': {
      const lost = done.missing
        ? ` ${count(done.missing, 'picture or file is', 'pictures or files are')} missing in the library.`
        : '';
      return `Exported ${count(done.notes, 'note', 'notes')} to “${done.name}”.${lost}`;
    }
    case 'stopped':
      return done.name ? `Stopped. What was written until then is in “${done.name}”.` : 'Stopped. Nothing was written.';
    case 'refused':
      return NO_FOLDER[done.why];
    case 'long':
      return FOLDER_TOO_DEEP;
    case 'wrong':
      return `The export did not work: ${PLAIN[done.why]}.`;
    case 'cancelled':
      return null;
  }
}

export const useExport = create<Run>((set, get) => {
  const app = () => useApp.getState();
  exporting.tell = (done, total) => {
    const { going } = get();
    if (!going) return;
    set({ going: { ...going, done, total } });
    // Only once the folder is chosen is there something to show. Settings shows it in its own row.
    if (app().dialog === null) app().set({ dialog: 'export' });
  };
  const run = async (what: 'markdown' | 'everything', work: () => Promise<ExportDone>) => {
    if (get().going) return app().set({ dialog: 'export' });
    await flushAll();
    set({ going: { done: 0, total: 0, what } });
    try {
      const words = exportWords(await work());
      if (words) app().set({ toast: { text: words } });
    } catch (e) {
      app().set({ toast: { text: `The export did not work: ${PLAIN[asTrouble(e).why]}.` } });
    } finally {
      set({ going: null });
      if (app().dialog === 'export') app().set({ dialog: null });
    }
  };
  return {
    going: null,
    markdown: (what) => run('markdown', () => ask('export.markdown', what)),
    everything: () => run('everything', () => ask('export.everything')),
    stop: () => void ask('export.stop'),
  };
});
