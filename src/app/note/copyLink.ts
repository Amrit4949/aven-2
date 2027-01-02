/* "Copy a link": the clipboard holds the title as words and the link as a chip, so that pasted into a note it
   is a link and pasted anywhere else it is the title. A link to a heading is "Note › Heading". */

import { SEPARATOR } from '../../shared/doc/headings';
import { useApp } from '../state/app';

async function put(id: string, words: string, anchor: string | null): Promise<void> {
  const chip = document.createElement('span');
  chip.dataset.chip = 'noteLink';
  chip.dataset.id = id;
  chip.dataset.title = words;
  if (anchor) chip.dataset.anchor = anchor;
  chip.textContent = words;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob([words], { type: 'text/plain' }),
        'text/html': new Blob([chip.outerHTML], { type: 'text/html' }),
      }),
    ]);
    useApp.getState().set({ toast: { text: 'Link copied. Paste it into a note' } });
  } catch {
    useApp.getState().set({ toast: { text: 'The link could not be copied' } });
  }
}

export const copyLink = (id: string, name: string): Promise<void> => put(id, name, null);
export const copyHeadingLink = (id: string, name: string, bid: string, heading: string): Promise<void> =>
  put(id, `${name}${SEPARATOR}${heading}`, bid);
