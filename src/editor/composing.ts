/* A change made to the note while a word is being composed ends the word, and its first letters are written twice:
   "रा" and "राज्य" become "राराज्य". What comes by itself, a picture that has been written or got, waits here. */

import type { EditorView } from '@tiptap/pm/view';

/** Something in a line that has no letters, a picture or a grey box, needs this in it. Where nothing before the caret
    has letters the browser forgets a word that is being composed, and its first sign is written twice: Hindi right
    after a picture. The sign has no width, and is no part of the note. */
export function letter(): HTMLElement {
  const el = document.createElement('span');
  el.className = 'no-width';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = '\u200b';
  return el;
}

/** Goes on at once, or when the word being composed is there. */
export async function wordDone(view: EditorView): Promise<void> {
  while (view.composing) {
    await new Promise<void>((done) => {
      view.dom.addEventListener('compositionend', () => setTimeout(done, 60), { once: true });
      // The editor may be told late, or not at all when the field is left.
      setTimeout(done, 500);
    });
  }
}
