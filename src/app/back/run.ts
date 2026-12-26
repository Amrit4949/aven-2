/* Bringing notes back from the Drive copy, as the window sees it. It lives beside the dialog, not in it: the work goes
   on when the dialog is closed, and the dialog finds it again when it is opened. */

import { create } from 'zustand';
import { cameIn, type BackFrom, type BackLook, type BroughtBack } from '../../shared/back';
import { PLAIN } from '../../shared/trouble';
import { beforeClosing, bringing, useApp } from '../state/app';
import { ask } from '../state/ask';
import { flushAll } from '../state/savers';
import { asTrouble } from '../state/trouble';

type No = Extract<BackLook, { ok: false }>['why'];
export type Phase =
  | { at: 'idle' }
  /** The first start. `found`: there is a copy in Google Drive on this computer. */
  | { at: 'offer'; found: boolean }
  | { at: 'looking' }
  | { at: 'no'; why: No }
  | { at: 'found'; look: Extract<BackLook, { ok: true }> }
  | { at: 'going'; done: number; total: number; stopping: boolean }
  | { at: 'report' }
  | { at: 'wrong'; text: string };

interface Run {
  phase: Phase;
  from: BackFrom;
  offer: (found: boolean) => void;
  look: (from: BackFrom) => Promise<void>;
  bring: (history: boolean) => Promise<void>;
  stop: () => void;
  report: () => void;
  /** The dialog is closed. What is being brought back goes on. */
  leave: () => void;
}

export const lastBack = (settings: Record<string, unknown>): BroughtBack | null =>
  (settings.broughtBack as BroughtBack | undefined) ?? null;

export const useBack = create<Run>((set, get) => {
  let asked = 0;
  const open = () => useApp.getState().dialog === 'back';
  return {
    phase: { at: 'idle' },
    from: 'ask',
    offer: (found) => {
      set({ phase: { at: 'offer', found } });
      useApp.getState().set({ dialog: 'back' });
    },
    look: async (from) => {
      if (['going', 'looking'].includes(get().phase.at)) return;
      const mine = (asked += 1);
      set({ phase: { at: 'looking' }, from });
      try {
        const look = await ask('back.look', from);
        if (mine !== asked) return void ask('back.leave'); // the dialog was closed meanwhile
        if (look.ok) set({ phase: { at: 'found', look } });
        else if (look.why !== 'cancelled') set({ phase: { at: 'no', why: look.why } });
        // Without Google Drive on this computer the person says where the copy is.
        else if (from !== 'ask') {
          set({ phase: { at: 'idle' } });
          await get().look('ask');
        } else useApp.getState().set({ dialog: null });
      } catch (e) {
        if (mine === asked)
          set({ phase: { at: 'wrong', text: `The copy could not be looked into: ${PLAIN[asTrouble(e).why]}.` } });
      }
    },
    bring: async (history) => {
      if (get().phase.at !== 'found') return;
      set({ phase: { at: 'going', done: 0, total: 0, stopping: false } });
      bringing.back = (done, total) => {
        const { phase } = get();
        if (phase.at === 'going') set({ phase: { ...phase, done, total } });
      };
      const app = useApp.getState();
      try {
        // Words typed a moment ago first, so that none of them meets a change from the other side.
        for (const save of beforeClosing) save();
        await flushAll();
        const report = await ask('back.bring', { history });
        await app.refresh();
        set({ phase: report ? { at: 'report' } : { at: 'no', why: 'unread' } });
        if (!open())
          app.set({
            toast: {
              text: !report
                ? 'The copy cannot be read now. Nothing was changed.'
                : report.stopped
                  ? 'Bringing back was stopped.'
                  : cameIn(report)
                    ? 'Your notes are back.'
                    : 'Nothing new was in the copy.',
              ...(report ? { action: { label: 'See report', run: () => get().report() } } : {}),
            },
          });
      } catch (e) {
        await app.refresh().catch(() => undefined);
        const text = `It stopped: ${PLAIN[asTrouble(e).why]}. What came until then is here and whole. When that is put right, bring back again: it goes on from there.`;
        set({ phase: { at: 'wrong', text } });
        if (!open()) app.set({ news: text });
      } finally {
        bringing.back = undefined;
        useApp.getState().reopen(); // the open note and the pads may have a later text now
      }
    },
    stop: () => {
      const { phase } = get();
      if (phase.at !== 'going') return;
      set({ phase: { ...phase, stopping: true } });
      void ask('back.stop');
    },
    report: () => {
      if (get().phase.at !== 'going') set({ phase: { at: 'report' } });
      useApp.getState().set({ dialog: 'back' });
    },
    leave: () => {
      const { at } = get().phase;
      if (at === 'going') return;
      asked += 1;
      if (at === 'found') void ask('back.leave');
      set({ phase: { at: 'idle' } });
    },
  };
});

/** Opens the dialog and looks. */
export function openBack(from: BackFrom): void {
  useApp.getState().set({ dialog: 'back' });
  void useBack.getState().look(from);
}

/** At the first start: a new, empty Aven asks once whether there is a copy in Drive. */
export async function offerBack(): Promise<void> {
  if (useApp.getState().dialog !== null) return;
  const { ask: wanted, found } = await ask('back.offer');
  if (wanted && useApp.getState().dialog === null) useBack.getState().offer(found);
}
