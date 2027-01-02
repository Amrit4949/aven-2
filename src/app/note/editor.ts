/* The one editor of the window. It is made once and shows one note after another. */

import { useEditor, type Editor, type UseEditorOptions } from '@tiptap/react';
import { Answers } from '../../editor/commands/answers';
import { Keys } from '../../editor/commands/keys';
import { Wrap } from '../../editor/commands/wrap';
import { AskedRange } from '../../editor/plugins/askedRange';
import { CopyOut, plainText } from '../../editor/plugins/copyOut';
import { Paste } from '../../editor/plugins/paste';
import { Pen } from '../../editor/pen/penLayer';
import { DrawingKeys } from '../../editor/plugins/drawingKeys';
import { Find } from '../../editor/plugins/find';
import { Folding } from '../../editor/plugins/folding';
import { HeadingIds } from '../../editor/plugins/headingIds';
import { HindiKeys } from '../../editor/plugins/hindiKeys';
import { HindiSpacing } from '../../editor/plugins/hindiSpacing';
import { LinkPicker } from '../../editor/plugins/linkPicker';
import { NoteLinks } from '../../editor/plugins/noteLinks';
import { VideoKeys } from '../../editor/plugins/videoView';
import { RecordPlace } from '../../editor/plugins/recordAt';
import { WebLinks } from '../../editor/plugins/webLinks';
import { noteSchema } from '../../editor/schema';
import { pasteHost, say } from './pasteHost';
import { withPictures } from './pictures';

const extensions = [
  ...withPictures(noteSchema()),
  Folding,
  Answers,
  Find,
  AskedRange,
  RecordPlace,
  NoteLinks,
  WebLinks,
  HeadingIds,
  LinkPicker,
  Pen.configure({ say }),
  DrawingKeys,
  VideoKeys,
  HindiKeys,
  HindiSpacing,
  Wrap,
  Keys,
  Paste.configure({ host: pasteHost }),
  CopyOut,
];

/* Made once, on purpose. If a drawing of the window handed over new options while the pen is on,
   TipTap would store "cannot be written in" as an option, and the note would stay locked after it. */
const options: UseEditorOptions = {
  extensions,
  immediatelyRender: true,
  // Of TipTap's own reading of pasted words only the web address is kept: the others turned "== b and c ==" into a
  // highlight and lost its signs. Markdown and the old Aven's signs are read in plugins/paste.ts.
  enablePasteRules: ['link'],
  shouldRerenderOnTransaction: false,
  editorProps: {
    attributes: { class: 'note', spellcheck: 'false', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Note' },
    clipboardTextSerializer: plainText,
  },
};

export function useNoteEditor(): Editor {
  return useEditor(options) as Editor;
}
