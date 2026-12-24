/* "Copy a link": the clipboard holds the title as words and the link as a chip, so that pasted into a note it
   is a link and pasted anywhere else it is the title. */

import { useApp } from '../state/app';

export async function copyLink(id: string, name: string): Promise<void> {
  const chip = document.createElement('span');
  chip.dataset.chip = 'noteLink';
  chip.dataset.id = id;
  chip.dataset.title = name;
  chip.textContent = name;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': new Blob([name], { type: 'text/plain' }),
        'text/html': new Blob([chip.outerHTML], { type: 'text/html' }),
      }),
    ]);
    useApp.getState().set({ toast: { text: 'Link copied. Paste it into a note' } });
  } catch {
    useApp.getState().set({ toast: { text: 'The link could not be copied' } });
  }
}
