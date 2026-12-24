/* Bringing in old notes, as the window sees it. It lives beside the dialog, not in it: the work goes on
   when the dialog is closed, and the dialog finds it again when it is opened. */

import { create } from 'zustand';
import { PLAIN } from '../../shared/trouble';
import type { BroughtIn, LeaveOut, OldFrom, OldLook } from '../../shared/old';
import { beforeClosing, bringing, useApp } from '../state/app';
import { ask } from '../state/ask';
import { flushAll } from '../state/savers';
import { asTrouble } from '../state/trouble';

type Found = Extract<OldLook, { ok: true }>;
export type Phase =
  | { at: 'idle' }
  | { at: 'looking' }
  | { at: 'no'; why: Extract<OldLook, { ok: false }>['why']; need?: number }
  | { at: 'found'; look: Found }
  | { at: 'going'; done: number; total: number; stopping: boolean }
  | { at: 'report' }
  | { at: 'wrong'; text: string };

/** The old library cannot be had from this computer. Then its other copies are worth something. */
export const NOT_HERE: ReadonlySet<string> = new Set(['lost', 'barred', 'unreadable', 'empty']);

interface Run {
  phase: Phase;
  /** It was looked at, and cannot be had from this computer. */
  notHere: boolean;
  from: OldFrom;
  look: (from: OldFrom) => Promise<void>;
  bring: (leave: LeaveOut) => Promise<void>;
  stop: () => void;
  report: () => void;
  /** The dialog is closed. What is being brought in goes on. */
  leave: () => void;
}

export const lastReport = (settings: Record<string, unknown>): BroughtIn | null =>
  (settings.broughtIn as BroughtIn | undefined) ?? null;

export const useRun = create<Run>((set, get) => {
  let asked = 0;
  return {
    phase: { at: 'idle' },
    notHere: false,
    from: 'here',
    look: async (from) => {
      if (['going', 'looking'].includes(get().phase.at)) return;
      const mine = (asked += 1);
      set({ phase: { at: 'looking' }, from });
      try {
        const look = await ask('old.look', from);
        if (from === 'here') set({ notHere: !look.ok && NOT_HERE.has(look.why) });
        if (mine !== asked) return void ask('old.leave'); // the dialog was closed meanwhile
        if (look.ok) set({ phase: { at: 'found', look } });
        else if (look.why === 'cancelled') useApp.getState().set({ dialog: null });
        else set({ phase: { at: 'no', why: look.why, need: look.need } });
      } catch (e) {
        if (mine === asked)
          set({ phase: { at: 'wrong', text: `Your old library could not be looked at: ${PLAIN[asTrouble(e).why]}.` } });
      }
    },
    bring: async (leave) => {
      if (get().phase.at !== 'found') return;
      set({ phase: { at: 'going', done: 0, total: 0, stopping: false } });
      bringing.tell = (done, total) => {
        const { phase } = get();
        if (phase.at === 'going') set({ phase: { ...phase, done, total } });
      };
      const app = useApp.getState();
      try {
        // Words typed a moment ago first, so that none of them meets a change from the other side.
        for (const save of beforeClosing) save();
        await flushAll();
        const report = await ask('old.bring', leave);
        await app.refresh();
        set({ phase: { at: 'report' } });
        if (useApp.getState().dialog !== 'bring')
          app.set({
            toast: {
              text: report.stopped ? 'Bringing in the old notes was stopped.' : 'Your old notes are here.',
              action: { label: 'See report', run: () => app.set({ dialog: 'bring' }) },
            },
          });
      } catch (e) {
        await app.refresh().catch(() => undefined);
        const text = `It stopped: ${PLAIN[asTrouble(e).why]}. What came until then is here and whole. When that is put right, start again: it goes on from there.`;
        set({ phase: { at: 'wrong', text } });
        if (useApp.getState().dialog !== 'bring') app.set({ news: text });
      } finally {
        bringing.tell = undefined;
        useApp.getState().reopen(); // the open note and the pads may have a newer text now
      }
    },
    stop: () => {
      const { phase } = get();
      if (phase.at !== 'going') return;
      set({ phase: { ...phase, stopping: true } });
      void ask('old.stop');
    },
    report: () => {
      if (get().phase.at !== 'going') set({ phase: { at: 'report' } });
      useApp.getState().set({ dialog: 'bring' });
    },
    leave: () => {
      const { at } = get().phase;
      if (at === 'going') return;
      asked += 1;
      if (at === 'found') void ask('old.leave');
      set({ phase: { at: 'idle' } });
    },
  };
});

/** Opens the dialog and looks. */
export function openBringIn(from: OldFrom): void {
  useApp.getState().set({ dialog: 'bring' });
  void useRun.getState().look(from);
}

/** At the start: an old library that has not been brought in yet is offered, until the person says "not now". */
export async function offerOld(): Promise<void> {
  const { settings } = useApp.getState();
  const last = lastReport(settings);
  if (settings.oldAsked || (last && !last.stopped)) return;
  if ((await ask('old.find')).here) openBringIn('here');
}
