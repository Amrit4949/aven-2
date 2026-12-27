/* The keys that work anywhere in the window. Writing keys are in editor/commands/registry.ts.
   Settings > Shortcuts is made from these two lists, so it can never show a key that does nothing. */

import { COMMANDS } from '../editor/commands/registry';
import { keyName } from '../shared/text/keyName';
import { takeBack } from './state/actions';
import { useApp } from './state/app';
import { printShown } from './print/open';
import { printableNow } from './print/run';

export interface AppKey {
  id: string;
  label: string;
  keys: string;
  run: () => void;
  /** Where the key means this. Elsewhere it is left alone. */
  when?: () => boolean;
}
const app = () => useApp.getState();
/** In the list, the sidebar, on Home or Tasks, or nowhere while no note is open. In a field, in the note and while
    the pen is on, Ctrl+Z takes back what was written or drawn. */
function inLists(): boolean {
  const at = document.activeElement ?? document.body;
  if (app().dialog || document.querySelector('.pen-bar') || at.closest('input, textarea, [contenteditable="true"]'))
    return false;
  return Boolean(at.closest('.note-list, .sidebar, .home')) || (at === document.body && app().spot.noteId === null);
}

export const APP_KEYS: AppKey[] = [
  {
    id: 'search',
    label: 'Search everything',
    keys: 'Ctrl+K',
    run: () => app().set({ dialog: app().dialog === 'search' ? null : 'search' }),
  },
  { id: 'new', label: 'New note', keys: 'Ctrl+N', run: () => app().newNote() },
  {
    id: 'list',
    label: 'Show or hide the list',
    keys: 'Ctrl+\\',
    run: () => app().setLook({ listOpen: !app().look.listOpen }),
  },
  { id: 'full', label: 'Full screen for the note', keys: 'Ctrl+Shift+F', run: () => app().set({ full: !app().full }) },
  { id: 'print', label: 'Print or save as PDF', keys: 'Ctrl+P', run: printShown, when: printableNow },
  { id: 'settings', label: 'Settings', keys: 'Ctrl+,', run: () => app().set({ dialog: 'settings' }) },
  { id: 'back', label: 'Back', keys: 'Alt+ArrowLeft', run: () => app().back() },
  { id: 'forward', label: 'Forward', keys: 'Alt+ArrowRight', run: () => app().forward() },
  {
    id: 'undo',
    label: 'Undo in the list, the sidebar and Tasks',
    keys: 'Ctrl+Z',
    run: () => void takeBack(),
    when: inLists,
  },
];
/** These are handled by the open note itself. */
export const NOTE_KEYS = [
  { label: 'Find in this note', keys: 'Ctrl+F' },
  { label: 'Find and replace', keys: 'Ctrl+H' },
  { label: 'Bigger text in this note', keys: 'Ctrl+=' },
  { label: 'Smaller text in this note', keys: 'Ctrl+-' },
  { label: 'Usual text size', keys: 'Ctrl+0' },
];
export const WRITING_KEYS = Object.values(COMMANDS).flatMap((c) => (c.keys ? [{ label: c.label, keys: c.keys }] : []));

export function listenForKeys(): () => void {
  const byKeys = new Map(APP_KEYS.map((k) => [k.keys.toLowerCase(), k]));
  const down = (e: KeyboardEvent) => {
    if (e.isComposing || e.repeat) return;
    const hit = byKeys.get(keyName(e));
    if (!hit || hit.when?.() === false) return;
    e.preventDefault();
    e.stopPropagation();
    hit.run();
  };
  const mouse = (e: MouseEvent) => {
    if (e.button === 3) app().back();
    if (e.button === 4) app().forward();
  };
  window.addEventListener('keydown', down, true);
  window.addEventListener('mouseup', mouse);
  return () => {
    window.removeEventListener('keydown', down, true);
    window.removeEventListener('mouseup', mouse);
  };
}
