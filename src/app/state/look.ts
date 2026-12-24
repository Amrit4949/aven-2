/* What belongs to this computer and not to the library: theme, sizes, which panes are open. */

import type { Theme } from '../../shared/api';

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
}
const KEY = 'aven.look';
const START: Look = {
  theme: 'light',
  scale: 1,
  listOpen: true,
  listWidth: 320,
  penSmart: true,
  folded: [],
  recentBooks: [],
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
  localStorage.setItem(KEY, JSON.stringify(look));
}
