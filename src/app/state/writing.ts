/* The setting `writing`: how a new note looks, until it is given a look of its own. */

import type { PageLook } from '../../main/library/library';
import { useApp } from './app';

/** `tidy`: text pasted from a PDF is tidied by itself. */
export const writingOf = (settings: Record<string, unknown>): PageLook & { tidy?: boolean } =>
  (settings.writing ?? {}) as PageLook & { tidy?: boolean };

/** The look a new note is made with. */
export const writingPage = (): PageLook => {
  const { tidy: _, spacing, ...page } = writingOf(useApp.getState().settings);
  // The usual spacing is said by saying nothing.
  return spacing ? { ...page, spacing } : page;
};
/** The size that "usual" means: the one new notes are made with. */
export const usualSize = (): number => writingOf(useApp.getState().settings).size ?? 16;
