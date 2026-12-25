/* The same for every field of the window as `hindiKeys.ts` does in a note: letters written right before others.
   A field can hold no sign apart from its words, so the browser takes the letters while a word is composed, and
   they are put back when it is there. A key pressed between a halant and a letter is done here. */

import { byHand, firstSign, joined, type Press } from '../../shared/text/clusters';

type Field = HTMLInputElement | HTMLTextAreaElement;
const fieldOf = (e: Event): Field | null => {
  const el = e.target;
  const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  // Only fields for words have a caret that can be asked for.
  return field && field.selectionStart !== null && !field.readOnly ? field : null;
};

/** Writes over a part of the field, and tells whoever listens, as a key would. */
function put(field: Field, text: string, from: number, to: number): void {
  field.setRangeText(text, from, to, 'end');
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

let composed: { field: Field; before: string; after: string } | null = null;

function begins(e: Event): void {
  const field = fieldOf(e);
  composed = field && {
    field,
    before: field.value.slice(0, field.selectionStart!),
    after: field.value.slice(field.selectionEnd!),
  };
}

function ends(e: CompositionEvent): void {
  const was = composed;
  composed = null;
  if (!was || was.field !== e.target) return;
  const { field, before, after } = was;
  const { value } = field;
  if (value === before + e.data + after) return;
  // Only what the browser does is mended: the word is there, and the sign after it, or a part of it, is gone. All else
  // was meant, as when an input method writes a word that stands there anew.
  for (let gone = 1; gone <= firstSign(after); gone += 1) {
    if (value !== before + e.data + after.slice(gone)) continue;
    const caret = before.length + e.data.length;
    put(field, after.slice(0, gone), caret, caret);
    field.setSelectionRange(caret, caret);
    return;
  }
}

const RUBS: Record<string, Press> = {
  deleteContentBackward: { back: true, word: false },
  deleteWordBackward: { back: true, word: true },
  deleteContentForward: { back: false, word: false },
  deleteWordForward: { back: false, word: true },
};

function key(e: InputEvent): void {
  const field = e.isComposing || !e.cancelable ? null : fieldOf(e);
  if (!field) return;
  const [from, to] = [field.selectionStart!, field.selectionEnd!];
  const [before, chosen, after] = [field.value.slice(0, from), field.value.slice(from, to), field.value.slice(to)];
  const what: Press | undefined = e.inputType === 'insertText' && e.data ? { text: e.data } : RUBS[e.inputType];
  if (!what) return;
  const rubsChosen = chosen !== '' && !('text' in what);
  const parted = chosen !== '' && (joined(before, chosen) || joined(chosen, after) || joined(before, after));
  const size = rubsChosen ? null : byHand(before, after, what);
  if (!parted && !size) return;
  put(field, 'text' in what ? what.text : '', from - (size?.back ?? 0), to + (size?.ahead ?? 0));
  e.preventDefault();
}

/** Heard before anything else in the window hears it. */
export function keepLetters(): void {
  window.addEventListener('compositionstart', begins, true);
  window.addEventListener('compositionend', ends, true);
  window.addEventListener('beforeinput', key, true);
}
