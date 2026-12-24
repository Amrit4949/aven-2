/* Bringing in old notes, as the window sees it. It lives beside the dialog, not in it: the work goes on
   when the dialog is closed, and the dialog finds it again when it is opened. */

import { create } from 'zustand';
import { PLAIN } from '../../shared/trouble';
import {
  sumOfInk,
  type BroughtIn,
  type LeaveOut,
  type OldFrom,
  type OldInkReport,
  type OldLook,
} from '../../shared/old';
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
  /** `ink`: the notes are here, and their pen marks are being placed. */
  | { at: 'going'; done: number; total: number; stopping: boolean; ink: boolean }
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
  /** Puts old pen marks on their words: those that wait, or all of them again. */
  place: (again: boolean) => Promise<void>;
  stop: () => void;
  report: () => void;
  /** The dialog is closed. What is being brought in goes on. */
  leave: () => void;
}

export const lastReport = (settings: Record<string, unknown>): BroughtIn | null =>
  (settings.broughtIn as BroughtIn | undefined) ?? null;

export const inkReport = (settings: Record<string, unknown>): OldInkReport | null =>
  (settings.oldInk as OldInkReport | undefined) ?? null;

export const useRun = create<Run>((set, get) => {
  let asked = 0;
  const follow = () => {
    bringing.tell = (done, total, ink) => {
      const { phase } = get();
      if (phase.at === 'going') set({ phase: { ...phase, done, total, ink } });
    };
  };
  /** Words typed a moment ago first, so that none of them meets a change from the other side. */
  const saveFirst = async () => {
    for (const save of beforeClosing) save();
    await flushAll();
  };
  const placeNow = async (again: boolean) => {
    await saveFirst();
    return ask('ink.place', again, useApp.getState().spot.noteId);
  };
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
      set({ phase: { at: 'going', done: 0, total: 0, stopping: false, ink: false } });
      follow();
      const app = useApp.getState();
      try {
        await saveFirst();
        const report = await ask('old.bring', leave);
        // The notes are here, whatever becomes of their marks: those that could not be placed wait in the library.
        if (!report.stopped)
          await placeNow(false).catch((e: unknown) =>
            app.set({ news: `Old pen marks could not be placed yet: ${PLAIN[asTrouble(e).why]}. ${WAIT}` }),
          );
        await app.refresh();
        set({ phase: { at: 'report' } });
        if (useApp.getState().dialog !== 'bring')
          app.set({
            toast: {
              text: report.stopped ? 'Bringing in the old notes was stopped.' : 'Your old notes are here.',
              action: seeReport,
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
    place: async (again) => {
      const before = get().phase;
      if (['going', 'looking', 'found'].includes(before.at)) return;
      set({ phase: { at: 'going', done: 0, total: 0, stopping: false, ink: true } });
      follow();
      const app = useApp.getState();
      try {
        const out = await placeNow(again);
        await app.refresh();
        const n = sumOfInk(inkReport(useApp.getState().settings)).notes;
        const text = out.failed
          ? `The pen marks of ${out.failed === 1 ? 'one old note' : `${out.failed} old notes`} could not be placed. ${WAIT}`
          : out.stopped
            ? 'Placing the old pen marks was stopped. The rest can follow.'
            : `The pen marks of ${n === 1 ? 'one old note' : `${n} old notes`} are placed.`;
        app.set({ toast: { text, ...(lastReport(useApp.getState().settings) ? { action: seeReport } : {}) } });
      } catch (e) {
        await app.refresh().catch(() => undefined);
        app.set({ news: `Old pen marks could not be placed yet: ${PLAIN[asTrouble(e).why]}. ${WAIT}` });
      } finally {
        bringing.tell = undefined;
        // The dialog may have been opened meanwhile. It goes on with what came of the notes.
        set({ phase: useApp.getState().dialog === 'bring' ? { at: 'report' } : { at: 'idle' } });
        useApp.getState().reopen();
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

const WAIT = 'They are kept, and Aven tries again at the next start.';
const seeReport = { label: 'See report', run: () => useRun.getState().report() };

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

/** At the start: pen marks that came with an earlier Aven, or were left when it was closed, get their place. */
export async function placeWaiting(): Promise<void> {
  if (useRun.getState().phase.at === 'idle' && (await ask('ink.waiting'))) await useRun.getState().place(false);
}
