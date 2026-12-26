/* What the window knows of the helper: whether there is a key (never the key), and which box is open. Without a
   key, or switched off, nothing of the helper is shown but its group in Settings. */

import { create } from 'zustand';
import { aiSettings } from '../../shared/ai';
import { useApp } from './app';
import { ask } from './ask';

/** What the box is about. */
export type About = 'words' | 'note' | 'picture';
export interface Box {
  noteId: string;
  about: About;
  /** For a picture: the id of its file and its place in the note. */
  picture?: { id: string; pos: number };
  /** Opened with the keys: then its field takes them. */
  byKey: boolean;
  /** A new one for each opening. */
  n: number;
}

interface Helper {
  key: boolean;
  canKeep: boolean;
  box: Box | null;
  look: () => Promise<void>;
  show: (box: Omit<Box, 'n'>) => void;
  close: () => void;
}

let opened = 0;
export const useHelper = create<Helper>()((set) => ({
  key: false,
  canKeep: false,
  box: null,
  look: async () => {
    const { key, canKeep } = await ask('ai.state');
    set({ key, canKeep });
  },
  show: (box) => set({ box: { ...box, n: (opened += 1) } }),
  close: () => set({ box: null }),
}));

/** Whether the helper is offered: there is a key, and it is switched on. */
export const useReady = (): boolean => {
  const key = useHelper((s) => s.key);
  const on = useApp((s) => aiSettings(s.settings.ai).on);
  return key && on;
};
export const isReady = (): boolean => useHelper.getState().key && aiSettings(useApp.getState().settings.ai).on;
