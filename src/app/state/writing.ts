/* The setting `writing`: how a new note looks, until it is given a look of its own. */

import type { PageLook } from '../../main/library/library';
import { NEW_SIZE } from '../../shared/doc/look';
import { useApp } from './app';

/** What the setting holds: only what the owner chose. `tidy`: text pasted from a PDF is tidied by itself. */
export type Writing = Omit<PageLook, 'room'> & { room?: 'usual' | 'more'; tidy?: boolean };

export const writingOf = (settings: Record<string, unknown>): Writing => (settings.writing ?? {}) as Writing;

/** The look a new note is made with. Its size and room are written into it, so that a note that says neither, as
    every note made before them, keeps the look it has. */
export const writingPage = (): PageLook => {
  const { tidy: _, spacing, size, room, ...page } = writingOf(useApp.getState().settings);
  return {
    ...page,
    size: size ?? NEW_SIZE,
    ...(room === 'usual' ? {} : { room: 'more' as const }),
    // The usual spacing is said by saying nothing.
    ...(spacing ? { spacing } : {}),
  };
};
/** The size that "usual" means: the one new notes are made with. */
export const usualSize = (): number => writingOf(useApp.getState().settings).size ?? NEW_SIZE;
