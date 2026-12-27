/* What belongs to this computer and not to the library: theme, sizes, which panes are open. */

import type { Theme } from '../../shared/api';
import { PRINT_START, type PrintOptions } from '../../shared/print';

export interface Look {
  theme: Theme;
  scale: number;
  listOpen: boolean;
  listWidth: number;
  penSmart: boolean;
  /** The sections of the sidebar that are folded. */
  folded: string[];
  /** The notebooks notes were last moved to, the newest first. */
  recentBooks: string[];
  /** The notes opened last on this computer, the last first, each with when. */
  opened: { id: string; at: number }[];
  /** The searches made last in the search box, the last first. */
  searched: string[];
  /** The choices made last in the print dialog. */
  print: PrintOptions;
}
const OPENED = 30;
export const opened = (was: Look['opened'], id: string, at: number): Look['opened'] =>
  [{ id, at }, ...was.filter((o) => o.id !== id)].slice(0, OPENED);
const KEY = 'aven.look';
const START: Look = {
  theme: 'light',
  scale: 1,
  listOpen: true,
  listWidth: 320,
  penSmart: true,
  folded: [],
  recentBooks: [],
  opened: [],
  searched: [],
  print: PRINT_START,
};

export function readLook(): Look {
  try {
    return { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Look>) };
  } catch {
    return START;
  }
}

/** Puts a look on the page and remembers it. */
export function applyLook(look: Look): void {
  document.documentElement.dataset.theme = look.theme;
  document.documentElement.style.setProperty('--list-width', `${look.listWidth}px`);
  window.aven.setTheme(look.theme);
  window.aven.setScale(look.scale);
  keepLook(look);
}
export const keepLook = (look: Look): void => localStorage.setItem(KEY, JSON.stringify(look));
