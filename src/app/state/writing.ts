/* The setting `writing`: how a new note looks, until it is given a look of its own. */

import type { PageLook } from '../../main/library/library';
import { useApp } from './app';

export const writingOf = (settings: Record<string, unknown>): PageLook => (settings.writing ?? {}) as PageLook;

/** The look a new note is made with. */
export const writingPage = (): PageLook => ({ ...writingOf(useApp.getState().settings) });
/** The size that "usual" means: the one new notes are made with. */
export const usualSize = (): number => writingOf(useApp.getState().settings).size ?? 16;
