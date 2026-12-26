/* The answer as it will look in the note: a second editor that cannot be written in, with its hidden answers all
   open so that they can be read before they go in. It never takes the keys. */

import { EditorContent, useEditor, type Editor, type UseEditorOptions } from '@tiptap/react';
import { useEffect } from 'react';
import { openDoc } from '../../editor/openDoc';
import { answersKey, type AnswerAsk } from '../../editor/plugins/hiddenAnswer';
import { noteSchema } from '../../editor/schema';
import type { NoteDoc } from '../../shared/doc/types';
import { withPictures } from './pictures';

const options: UseEditorOptions = {
  extensions: withPictures(noteSchema()),
  editable: false,
  immediatelyRender: true,
  shouldRerenderOnTransaction: false,
  editorProps: { attributes: { class: 'note', spellcheck: 'false', 'aria-label': 'Answer' } },
};

export function AnswerView({ doc }: { doc: NoteDoc }) {
  const editor = useEditor(options) as Editor;
  useEffect(() => {
    try {
      openDoc(editor, doc);
    } catch {
      return; // a shape the note cannot hold: what was drawn before stays
    }
    editor.view.dispatch(editor.state.tr.setMeta(answersKey, { all: true } satisfies AnswerAsk));
  }, [editor, doc]);
  return <EditorContent editor={editor} className="note-holder" />;
}
