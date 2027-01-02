/* The menu key (or Shift+F10) on a chosen picture, drawing, contents list, file, recording or video: its own menu, as a right press on it
   gives, with the keys in it. Without this the words menu came, and size, caption and the rest were for the mouse
   only. */

import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';

/** What to press for each kind, inside what stands for it in the page. */
const PRESS: Record<string, string> = {
  picture: '.pic',
  drawing: '.drawing',
  attachment: '.file-chip button',
  recording: '.rec-more',
  video: '.video',
  contents: '.contents',
};

/** Listens before every other handler of the menu key. Answers how to stop listening. */
export function menuByKey(editor: Editor): () => void {
  const context = (e: MouseEvent) => {
    // A right press of the mouse goes its own way, and so does the press made below.
    if (e.button === 2 || !editor.view.dom.contains(e.target as Node)) return;
    const { selection } = editor.state;
    if (!(selection instanceof NodeSelection)) return;
    const css = PRESS[selection.node.type.name];
    const dom = editor.view.nodeDOM(selection.from);
    if (!css || !(dom instanceof HTMLElement)) return;
    const on = dom.matches(css) ? dom : dom.querySelector<HTMLElement>(css);
    if (!on) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const box = on.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
    // A recording's player and a contents list offer more to the keys than to a right press.
    const { name } = selection.node.type;
    if (name === 'recording' || name === 'contents')
      on.dispatchEvent(new CustomEvent('pressed-by-key', { bubbles: true }));
    if (name === 'recording') on.click();
    else on.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, ...at }));
    keysIntoMenu(editor);
  };
  window.addEventListener('contextmenu', context, true);
  return () => window.removeEventListener('contextmenu', context, true);
}

/** The first row of the menu that has just opened takes the keys; they go back to the note when it goes. */
function keysIntoMenu(editor: Editor): void {
  let tries = 0;
  const take = () => {
    const first = document.querySelector<HTMLElement>('.layer [role^="menuitem"]:not(:disabled)');
    if (!first) {
      if ((tries += 1) < 30) requestAnimationFrame(take);
      return;
    }
    // A menu that is still being placed is see-through, and cannot take the keys yet.
    requestAnimationFrame(() => first.focus());
    const layer = first.closest('.layer') as HTMLElement;
    const gone = new MutationObserver(() => {
      if (layer.isConnected) return;
      gone.disconnect();
      if (!editor.isDestroyed && document.activeElement === document.body) editor.view.focus();
    });
    gone.observe(document.body, { childList: true });
  };
  requestAnimationFrame(take);
}
