/* In a note with letter spacing, its Hindi keeps the usual spacing, so that the letters stay joined. This only marks
   where it stands (styles/note.css does the rest): a line of Hindi alone, and an empty line, as a whole; in a mixed
   line each run of Devanagari. The note is not changed, and in a note with usual spacing nothing is marked at all.

   While a word is being composed the marks only move with the words: a mark made anew around the word would end it,
   and type its first letters twice. They are made again when the word is there. */

import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { devanagariRuns, onlyDevanagari } from '../../shared/text/devanagari';
import { wordDone } from '../composing';

interface Marks {
  on: boolean;
  set: DecorationSet;
}
export const spacingKey = new PluginKey<Marks>('letterSpacing');
const HINDI = { class: 'hindi' };

declare module '@tiptap/core' {
  interface Storage {
    letterSpacing: { on: boolean };
  }
}

/** Where the marks stand in one line, from its start: null for the line as a whole. */
type Found = { from: number; to: number }[] | null;
const read = new WeakMap<PMNode, Found>();

function found(line: PMNode): Found {
  let out = read.get(line);
  if (out !== undefined) return out;
  // A thing that stands in the line (a picture, a chip) keeps its place, and ends a run.
  let text = '';
  line.forEach((child) => (text += child.isText ? child.text! : '\ufffc'.repeat(child.nodeSize)));
  out = !line.content.size || onlyDevanagari(text) ? null : devanagariRuns(text);
  read.set(line, out);
  return out;
}

function draw(doc: PMNode): DecorationSet {
  const list: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Code keeps its own letters.
    if (node.type.spec.code) return false;
    const runs = found(node);
    if (runs === null) list.push(Decoration.node(pos, pos + node.nodeSize, HINDI));
    else
      for (const run of runs)
        list.push(
          // What is typed at the end of a run belongs to it from the first sign on.
          Decoration.inline(pos + 1 + run.from, pos + 1 + run.to, HINDI, { inclusiveStart: true, inclusiveEnd: true }),
        );
    return false;
  });
  return DecorationSet.create(doc, list);
}

/** Says whether the open note has letter spacing. */
export function setSpaced(editor: Editor, on: boolean): void {
  editor.storage.letterSpacing.on = on;
  if (spacingKey.getState(editor.state)?.on === on) return;
  editor.view.dispatch(editor.state.tr.setMeta(spacingKey, 'anew').setMeta('addToHistory', false));
}

export const HindiSpacing = Extension.create<object, { on: boolean }>({
  name: 'letterSpacing',
  addStorage: () => ({ on: false }),
  addProseMirrorPlugins() {
    const storage = this.storage;
    const marks = (doc: PMNode): Marks => ({ on: storage.on, set: storage.on ? draw(doc) : DecorationSet.empty });
    return [
      new Plugin<Marks>({
        key: spacingKey,
        state: {
          init: (_, state) => marks(state.doc),
          apply(tr, old) {
            if (tr.getMeta(spacingKey) === 'anew') return marks(tr.doc);
            if (!old.on || !tr.docChanged) return old;
            if (tr.getMeta('composition') !== undefined) return { on: true, set: old.set.map(tr.mapping, tr.doc) };
            return marks(tr.doc);
          },
        },
        props: {
          decorations: (state) => spacingKey.getState(state)?.set,
          handleDOMEvents: {
            compositionend: (view) => {
              if (storage.on)
                void wordDone(view).then(() => {
                  if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(spacingKey, 'anew'));
                });
              return false;
            },
          },
        },
      }),
    ];
  },
});
