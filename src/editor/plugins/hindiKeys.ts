/* Hindi written right before other letters. The browser lets no caret stand between a halant and the letter after
   it (see clusters.ts), so that "राज्य" written before "संविधान" lost its "सं". Two things keep the letters apart:
     - While a word is being composed, a sign without width stands between it and the letters after it, and before
       it if a halant is there. It is no part of the note.
     - A key pressed at such a place is done here, in the note itself, and not by the browser.
   In a link the browser would write behind such a sign, outside of the link. There none stands, and what the browser
   took is put back when the word is there. */

import { Extension } from '@tiptap/core';
import { Fragment } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { byHand, endsInHalant, firstSign, joined, type Press } from '../../shared/text/clusters';
import { letter } from '../composing';

/** Where the signs stand: before the word that is composed, and behind it. */
interface Walls {
  before: number | null;
  behind: number | null;
}
interface Kept extends Walls {
  /** Another one in another note, and after every change that is not the input method's. */
  era: object;
}
const wallKey = new PluginKey<Kept>('hindiKeys');
const NONE: Walls = { before: null, behind: null };
/** The editor reads the end of a composed word 20 ms after it. The signs stay until then. */
const READ = 40;

/** The words of the line on both sides of the chosen ones. What is no word counts as one other sign. */
function sides(state: EditorState): { before: string; after: string } | null {
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return null;
  const { $from, $to } = selection;
  if (!$from.sameParent($to)) return null;
  const line = $from.parent;
  return {
    before: line.textBetween(0, $from.parentOffset, null, '\ufffc'),
    after: line.textBetween($to.parentOffset, line.content.size, null, '\ufffc'),
  };
}

/** Where signs are needed for a word composed at the caret. */
function wallsFor(state: EditorState, around: { before: string; after: string }): Walls {
  const { before, after } = around;
  const { $from, $to } = state.selection;
  if ([...$from.marks(), ...($to.nodeAfter?.marks ?? [])].some((m) => m.type.name === 'link')) return NONE;
  return {
    // Words with different marks are apart on the page already.
    before: $from.textOffset && joined(before, after) ? state.selection.from : null,
    behind: /^[\p{L}\p{M}]/u.test(after) ? state.selection.to : null,
  };
}

/** Puts back what the browser took while a word was composed: the sign after it, or a part of it. Where the word was
    begun inside a sign it may take more, and write elsewhere. All else was meant, as when an input method writes a
    word that stands there anew. */
function putBack(view: EditorView, was: EditorState, word: string): void {
  const around = sides(was);
  const { doc, selection } = view.state;
  const { $from, $to } = was.selection;
  const start = $from.start();
  if (!around || start > doc.content.size) return;
  const $now = doc.resolve(start);
  if (!$now.parent.isTextblock || $now.start() !== start) return;
  const { before, after } = around;
  const text = $now.parent.textBetween(0, $now.parent.content.size, null, '\ufffc');
  if (text === before + word + after) return;
  const taken = Array.from({ length: firstSign(after) }, (_, i) => after.slice(i + 1));
  if (!joined(before, after) && !taken.some((rest) => text === before + word + rest)) return;
  // The line as it was, with the word in it. One step of undo with the word itself.
  const line = $from.parent.content;
  const marks = was.storedMarks ?? $from.marks();
  const whole = line
    .cut(0, $from.parentOffset)
    .append(Fragment.from(word ? was.schema.text(word, marks) : null))
    .append(line.cut($to.parentOffset));
  const tr = view.state.tr.replaceWith(start, $now.end(), whole).setMeta('joined', true);
  if ($now.sameParent(selection.$head))
    tr.setSelection(TextSelection.create(tr.doc, start + $from.parentOffset + word.length));
  view.dispatch(tr);
}

/** Does the key here if the browser would do it at another place. */
function press(view: EditorView, key: Press): boolean {
  const { state } = view;
  const around = sides(state);
  if (!around) return false;
  const { from, to, empty } = state.selection;
  const { before, after } = around;
  if ('text' in key) {
    const chosen = state.doc.textBetween(from, to, null, '\ufffc');
    const parted = !empty && (joined(before, chosen) || joined(chosen, after));
    if (!parted && !byHand(before, after, key)) return false;
    const own = () => view.state.tr.insertText(key.text).scrollIntoView();
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, key.text, own))) view.dispatch(own());
    return true;
  }
  // Chosen words are taken by the editor itself.
  const size = empty ? byHand(before, after, key) : null;
  if (!size) return false;
  view.dispatch(state.tr.delete(from - size.back, from + size.ahead).scrollIntoView());
  return true;
}

export const HindiKeys = Extension.create({
  name: 'hindiKeys',
  addProseMirrorPlugins() {
    /** The note as it was when the word was begun, and the word once it is there. */
    let was: EditorState | null = null;
    let word: string | null = null;
    const era = (state: EditorState) => wallKey.getState(state)!.era;
    const settle = (view: EditorView) => {
      // Nothing is put back into another note, nor over anything else that was written meanwhile.
      if (was && word !== null && era(was) === era(view.state)) putBack(view, was, word);
      was = word = null;
    };
    return [
      new Plugin<Kept>({
        key: wallKey,
        state: {
          init: () => ({ ...NONE, era: {} }),
          apply: (tr, { before, behind, era }) => ({
            before: before === null ? null : tr.mapping.map(before, -1),
            behind: behind === null ? null : tr.mapping.map(behind, 1),
            ...(tr.getMeta(wallKey) as Walls | undefined),
            era: tr.docChanged && !tr.getMeta('composition') ? {} : era,
          }),
        },
        props: {
          decorations: (state) => {
            const { before, behind } = wallKey.getState(state)!;
            const signs = [
              ...(before === null ? [] : [Decoration.widget(before, letter, { side: -1, key: 'before' })]),
              ...(behind === null ? [] : [Decoration.widget(behind, letter, { side: 1, key: 'behind' })]),
            ];
            return signs.length ? DecorationSet.create(state.doc, signs) : null;
          },
          handleDOMEvents: {
            compositionstart: (view) => {
              if (view.composing) return false;
              // Begun a second time without an end: the browser has lost its place. It is still the same word.
              if (!was || word !== null || era(was) !== era(view.state)) {
                settle(view);
                was = view.state;
              }
              const { state } = view;
              const around = sides(state);
              if (!around) return false;
              const [is, need] = [wallKey.getState(state)!, wallsFor(state, around)];
              // With marks of its own the word gets a piece of the page of its own: apart from a halant, and in
              // front of the sign where the line begins with it.
              const first = need.behind !== null && !state.selection.$from.parentOffset;
              const apart = !state.storedMarks && (first || endsInHalant(around.before));
              if (!apart && is.before === need.before && is.behind === need.behind) return false;
              const marks = apart ? state.selection.$from.marks() : state.storedMarks;
              view.dispatch(state.tr.setMeta(wallKey, need).setStoredMarks(marks));
              return false;
            },
            compositionend: (view, e) => {
              word = e.data;
              const done = () => {
                if (view.isDestroyed || view.composing) return;
                settle(view);
                const { before, behind } = wallKey.getState(view.state)!;
                if (before !== null || behind !== null) view.dispatch(view.state.tr.setMeta(wallKey, NONE));
              };
              setTimeout(done, READ);
              return false;
            },
          },
          handleKeyPress: (view, e) => press(view, { text: String.fromCharCode(e.charCode) }),
          handleKeyDown(view, e) {
            // Before a key of the input method the next word has not begun: that comes with "compositionstart".
            if (e.keyCode !== 229) settle(view);
            if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.altKey || e.metaKey || !view.editable) return false;
            return press(view, { back: e.key === 'Backspace', word: e.ctrlKey });
          },
        },
      }),
    ];
  },
});
