/* A note that is only shown: an older text, or a note in a safety copy. It is a second editor
   with none of the keys, the pen or the saving of the first, and it cannot be written in. */

import { EditorContent, useEditor, type Editor, type UseEditorOptions } from '@tiptap/react';
import { useEffect } from 'react';
import { openDoc } from '../../editor/openDoc';
import { noteSchema } from '../../editor/schema';
import type { NoteDoc } from '../../shared/doc/types';
import { withPictures } from './pictures';

const options: UseEditorOptions = {
  extensions: withPictures(noteSchema()),
  editable: false,
  immediatelyRender: true,
  shouldRerenderOnTransaction: false,
  editorProps: { attributes: { class: 'note', spellcheck: 'false', 'aria-label': 'Text' } },
};

export function Reading({ doc, title }: { doc: NoteDoc; title: string }) {
  const editor = useEditor(options) as Editor;
  useEffect(() => {
    openDoc(editor, doc);
  }, [editor, doc]);
  return (
    <div className="reading" tabIndex={0} role="document" aria-label={title || 'Untitled'}>
      <h3>{title || 'Untitled'}</h3>
      <EditorContent editor={editor} className="note-holder" />
    </div>
  );
}
