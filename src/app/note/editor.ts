/* The one editor of the window. It is made once and shows one note after another. */

import { useEditor, type Editor, type UseEditorOptions } from '@tiptap/react';
import { Keys } from '../../editor/commands/registry';
import { Wrap } from '../../editor/commands/wrap';
import { Pen } from '../../editor/pen/penLayer';
import { Find } from '../../editor/plugins/find';
import { Folding } from '../../editor/plugins/folding';
import { HiddenAnswers } from '../../editor/plugins/hiddenAnswer';
import { LinkPicker } from '../../editor/plugins/linkPicker';
import { NoteLinks } from '../../editor/plugins/noteLinks';
import { noteSchema } from '../../editor/schema';
import { withPictures } from './pictures';

const extensions = [
  ...withPictures(noteSchema()),
  Folding,
  HiddenAnswers,
  Find,
  NoteLinks,
  LinkPicker,
  Pen,
  Wrap,
  Keys,
];

/* Made once, on purpose. If a drawing of the window handed over new options while the pen is on,
   TipTap would store "cannot be written in" as an option, and the note would stay locked after it. */
const options: UseEditorOptions = {
  extensions,
  immediatelyRender: true,
  shouldRerenderOnTransaction: false,
  editorProps: {
    attributes: { class: 'note', spellcheck: 'false', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note' },
  },
};

export function useNoteEditor(): Editor {
  return useEditor(options) as Editor;
}
