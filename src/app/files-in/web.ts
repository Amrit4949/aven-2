/* "Bring in a web page", as the window sees it: an address, what would be kept, and keeping it. */

import { create } from 'zustand';
import { WEB_TROUBLE, type WebPreview } from '../../shared/import/web';
import { PLAIN } from '../../shared/trouble';
import { importing, useApp } from '../state/app';
import { ask } from '../state/ask';
import { flushAll } from '../state/savers';
import { asTrouble } from '../state/trouble';
import type { Destination } from '../ui/pickers';

interface Web {
  address: string;
  preview: WebPreview | null;
  /** What is being waited for; null while the person decides. */
  busy: 'page' | 'keeping' | null;
  fetched: { done: number; total: number };
  says: string;
  into: Destination;
  type: (address: string) => void;
  setInto: (into: Destination) => void;
  open: () => void;
  read: () => Promise<void>;
  keep: () => Promise<void>;
  close: () => void;
}

export const useWeb = create<Web>((set, get) => {
  const app = () => useApp.getState();
  importing.web = (done, total) => set({ fetched: { done, total } });
  return {
    address: '',
    preview: null,
    busy: null,
    fetched: { done: 0, total: 0 },
    says: '',
    into: { id: 'inbox' },
    type: (address) => set({ address, says: '' }),
    setInto: (into) => set({ into }),
    open: () => {
      const { place } = app().spot;
      const book = place.view === 'notes' ? place.where.notebookId : undefined;
      if (get().busy !== 'keeping') set({ into: { id: book ?? 'inbox' }, says: '' });
      app().set({ dialog: 'web' });
    },
    read: async () => {
      const address = get().address.trim();
      if (!address || get().busy) return;
      set({ busy: 'page', preview: null, says: '' });
      try {
        const look = await ask('web.read', address);
        // Closed or asked for another meanwhile: this answer is not wanted.
        if (get().busy !== 'page' || get().address.trim() !== address) return;
        set(look.ok ? { busy: null, preview: look.preview } : { busy: null, says: WEB_TROUBLE[look.why] });
      } catch (e) {
        set({ busy: null, says: `That did not work: ${PLAIN[asTrouble(e).why]}.` });
      }
    },
    keep: async () => {
      const { preview, into, busy } = get();
      if (!preview || busy) return;
      set({ busy: 'keeping', fetched: { done: 0, total: preview.pictures } });
      await flushAll();
      try {
        const kept = await ask('web.keep', preview.id, into);
        await app().refresh();
        set({ busy: null, preview: null, address: '' });
        if (!kept.ok || !kept.noteId) return;
        const lost = kept.lost ? ` ${kept.lost === 1 ? 'One picture' : `${kept.lost} pictures`} did not come.` : '';
        app().set({ dialog: null, toast: { text: `Kept.${lost}` } });
        app().openNote(kept.noteId);
      } catch (e) {
        set({ busy: null, says: `The page was not kept: ${PLAIN[asTrouble(e).why]}.` });
      }
    },
    close: () => {
      if (get().busy !== 'keeping') {
        void ask('web.stop');
        set({ busy: null, preview: null, says: '' });
      }
      app().set({ dialog: null });
    },
  };
});
