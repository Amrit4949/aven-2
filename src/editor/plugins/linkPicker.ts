/* "[[" opens a list of notes to link to. This part watches what is typed and which keys are pressed; the list
   itself is drawn by the window (src/app/note/LinkPicker.tsx). */

import { Extension, type Editor } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import type { EditorState } from '@tiptap/pm/state';
import { Suggestion } from '@tiptap/suggestion';

export const pickerKey = new PluginKey<{ active: boolean; query: string | null; range: { from: number; to: number } }>(
  'linkPicker',
);
export interface Typing {
  from: number;
  to: number;
  /** What stands after "[[". */
  query: string;
}
export interface PickerView {
  show: (typing: Typing | null) => void;
  /** True when the list has taken the key. */
  key: (event: KeyboardEvent) => boolean;
}
declare module '@tiptap/core' {
  interface Storage {
    linkPicker: { view: PickerView | null };
  }
}

/** The window's list hears of what is typed, until the answer is called. */
export function showPicker(editor: Editor, view: PickerView): () => void {
  editor.storage.linkPicker.view = view;
  return () => {
    editor.storage.linkPicker.view = null;
  };
}
/** A "[[" further back than this is just two brackets. */
const LONGEST = 120;

/** A link can stand in words, but not in code and not in the line of a hidden answer. */
function roomForLink(state: EditorState, at: number): boolean {
  const $at = state.doc.resolve(at);
  const type = state.schema.nodes.noteLink;
  if (!type || $at.parent.type.spec.code || $at.marks().some((m) => m.type.name === 'code')) return false;
  return $at.parent.canReplaceWith($at.index(), $at.index(), type);
}

export const LinkPicker = Extension.create<object, { view: PickerView | null }>({
  name: 'linkPicker',
  addStorage: () => ({ view: null }),
  addProseMirrorPlugins() {
    const storage = this.storage;
    const editor = this.editor;
    const show = (p: { range: { from: number; to: number }; query: string }) =>
      storage.view?.show({ ...p.range, query: p.query });
    return [
      Suggestion({
        editor,
        pluginKey: pickerKey,
        char: '[[',
        allowSpaces: true,
        allowedPrefixes: null,
        allow: ({ state, range }) => {
          if (range.to - range.from > LONGEST) return false;
          // What is typed after "]]" is no longer inside the brackets.
          const closed = state.doc.textBetween(range.from, range.to).indexOf(']]');
          if (closed >= 0 && closed < range.to - range.from - 2) return false;
          return roomForLink(state, range.from);
        },
        // Typing opens the list: not a paste, and not the caret moving into old brackets.
        shouldShow: ({ transaction }) =>
          Boolean(pickerKey.getState(editor.state)?.active) ||
          (transaction.docChanged && !['paste', 'drop'].includes(transaction.getMeta('uiEvent') as string)),
        render: () => ({
          onStart: show,
          onUpdate: show,
          onExit: () => storage.view?.show(null),
          onKeyDown: ({ event }) => event.keyCode !== 229 && (storage.view?.key(event) ?? false),
        }),
      }),
    ];
  },
});
