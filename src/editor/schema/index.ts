import type { Extensions } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { CodeBlock } from '@tiptap/extension-code-block';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableRow } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Superscript } from '@tiptap/extension-superscript';
import { Subscript } from '@tiptap/extension-subscript';
import { DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { UniqueID } from '@tiptap/extension-unique-id';
import { Placeholder } from '@tiptap/extensions';
import { shortId, WITH_ID } from '../../shared/doc/ids';
import { Comment, NoteHighlight, NoteTextStyle, NoteUnderline, Ring } from './marks';
import {
  Attachment,
  Callout,
  Drawing,
  NoteHeading,
  NoteLink,
  NoteTableCell,
  NoteTableHeader,
  Picture,
  Recording,
  Video,
} from './nodes';
import { Contents } from '../plugins/contentsView';
import { NoteTable } from '../plugins/fitTable';
import { HiddenAnswer } from '../plugins/hiddenAnswer';
import { Ink } from '../pen/inkMark';
import { UndoSteps } from '../plugins/undoSteps';

/** The ready-made keys are switched off: all keys come from commands/registry.ts. */
const noKeys = { addKeyboardShortcuts: () => ({}) };

/** Everything a note can hold. The editor, the importer's checks and the export all use this one list. */
export function noteSchema(): Extensions {
  return [
    StarterKit.configure({
      heading: false,
      underline: false,
      paragraph: false,
      codeBlock: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      undoRedo: { depth: 500, newGroupDelay: 600 },
      dropcursor: { width: 2, class: 'drop-line' },
      trailingNode: { node: 'paragraph' },
    }),
    Paragraph.extend(noKeys),
    CodeBlock.extend({
      // Everything the code block needs from the keyboard, without its Ctrl+Alt key.
      addKeyboardShortcuts() {
        const { 'Mod-Alt-c': _unused, ...rest } = this.parent?.() ?? {};
        return rest;
      },
    }),
    NoteHeading,
    NoteUnderline,
    NoteHighlight,
    NoteTextStyle,
    Superscript.extend(noKeys),
    Subscript.extend(noKeys),
    Ring,
    Comment,
    Ink,
    TaskList,
    TaskItem.configure({ nested: true }),
    NoteTable,
    TableRow,
    NoteTableCell,
    NoteTableHeader,
    HiddenAnswer,
    DetailsSummary,
    // Whether it is seen is the answer's business (hiddenAnswer.ts); TipTap's own view would hide it on its own.
    DetailsContent.extend({ addNodeView: () => null }),
    Callout,
    Picture,
    Drawing,
    Contents,
    Recording,
    Video,
    Attachment,
    NoteLink,
    UniqueID.configure({ types: WITH_ID, attributeName: 'bid', generateID: shortId }),
    UndoSteps,
    Placeholder.configure({ placeholder: 'Start writing' }),
  ];
}
