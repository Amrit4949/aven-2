/* A web address in a note acts as a link: a press opens it in the browser, in a heading as anywhere, also in a note
   in the trash. Ctrl, Shift and a drag choose words as always, and with the pen on nothing opens. The window opens
   nothing itself: it asks for a new window, and main/window.ts lets only http, https and mailto out. Nothing here
   reads or writes the note. */

import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { opens } from '../../shared/text/webTip';
import { penKey } from '../pen/penLayer';

/** The web link that was pressed or pointed at: its words, not a picture or a file that stands in it. */
export function webLinkAt(root: Element, target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element) || target.closest('.pic, .file-chip, .drawing, [data-chip]')) return null;
  const link = target.closest('a');
  return link && root.contains(link) ? link : null;
}

/** The address a link of the page stands for, as the note holds it: one that may not go out is drawn without it. */
export function addressAt(view: EditorView, link: Element): string {
  const pos = view.posAtDOM(link, 0);
  const marks = view.state.doc.nodeAt(pos)?.marks ?? [];
  return String(marks.find((m) => m.type.name === 'link')?.attrs.href ?? '');
}

export function openWeb(href: string): void {
  if (opens(href)) window.open(href, '_blank', 'noopener');
}

export const WebLinks = Extension.create({
  name: 'webLinks',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            // A note that is only read would be followed by the browser itself: every press goes one way.
            click: (view, event) => {
              if (webLinkAt(view.dom, event.target)) event.preventDefault();
              return false;
            },
          },
          handleClick: (view, _pos, event) => {
            if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return false;
            const link = webLinkAt(view.dom, event.target);
            if (!link || penKey.getState(view.state)?.on) return false;
            openWeb(link.getAttribute('href') ?? '');
            return true;
          },
        },
      }),
    ];
  },
});
