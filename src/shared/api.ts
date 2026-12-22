/* The only door between the window and the main process. The window never touches a
   file, the database or the network itself: it calls one of these names, and the main
   process checks the name before it runs anything. */

import type { Library } from '../main/library/library';

export const LIBRARY_CALLS = [
  'list',
  'readNote',
  'createNote',
  'saveNote',
  'move',
  'pin',
  'trash',
  'restore',
  'addTag',
  'removeTag',
  'versions',
  'readVersion',
  'restoreVersion',
  'spaces',
  'saveSpace',
  'notebooks',
  'saveNotebook',
  'removeNotebook',
  'tags',
  'tasks',
  'addTask',
  'tickTask',
  'settings',
  'saveSetting',
  'addFile',
] as const;
export type LibraryCall = (typeof LIBRARY_CALLS)[number];
/** The same functions the Library has, each answering later. */
export type LibraryApi = {
  [K in LibraryCall]: (...args: Parameters<Library[K]>) => Promise<Awaited<ReturnType<Library[K]>>>;
};

export type Theme = 'light' | 'paper' | 'dark';
export interface AvenBridge {
  call: (name: LibraryCall, args: unknown[]) => Promise<unknown>;
  /** The window is about to close: save now, then answer. */
  onFlush: (save: () => Promise<void>) => void;
  setTheme: (theme: Theme) => void;
  /** The size of everything in the window: 1 is normal. */
  setScale: (scale: number) => void;
  platform: string;
}
declare global {
  interface Window {
    aven: AvenBridge;
  }
}
