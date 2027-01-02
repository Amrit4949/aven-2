/* Every writing command, once. The toolbar, the selection bar, the menus, the keys and
   the shortcuts page are all made from this list, so a button can never be dead and a
   shown shortcut can never be false. test/app/keys.mjs presses every one of them.

   Keys: never Ctrl+Alt. On Indian keyboards that is AltGr, which types ₹ and Hindi signs. */

import { recordingNow } from '../plugins/recordAt';
import { Extension, type Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import type { IconName } from '../../app/ui/icons';
import { insertBox, placeForBox, stepPastBox } from '../pen/boxes';
import { CONTENTS } from './contents';
import { penKey } from '../pen/penLayer';
import { allShown, answersIn } from '../plugins/hiddenAnswer';
import { answerTables } from './answers';
import { clearPenMarks, hasPenMarks } from './penMarks';
import { tidyChange } from './tidy';
import { ask, commentable, heading, inList, keysBack, last, mark, sizeAt, step, ticking, today } from './kinds';

export type CommandId =
  | 'undo'
  | 'redo'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'code'
  | 'highlight'
  | 'superscript'
  | 'subscript'
  | 'keyTerm'
  | 'plain'
  | 'text'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bullets'
  | 'numbers'
  | 'todo'
  | 'tick'
  | 'quote'
  | 'callout'
  | 'codeBlock'
  | 'toggle'
  | 'answers'
  | 'answerTables'
  | 'divider'
  | 'table'
  | 'indent'
  | 'outdent'
  | 'bigger'
  | 'smaller'
  | 'fold'
  | 'link'
  | 'comment'
  | 'date'
  | 'picture'
  | 'file'
  | 'recording'
  | 'tidy'
  | 'drawing'
  | 'contents'
  | 'hideMarks'
  | 'clearMarks'
  | 'draw';

export { SIZES, last, setSize, sizeAt, today, type Ask } from './kinds';

export interface Command {
  id: CommandId;
  label: string;
  icon: IconName;
  keys?: string;
  on?: (e: Editor) => boolean;
  can: (e: Editor) => boolean;
  run: (e: Editor) => void;
}

export const COMMANDS: Record<CommandId, Command> = Object.fromEntries(
  (
    [
      {
        id: 'undo',
        label: 'Undo',
        icon: 'undo',
        keys: 'Ctrl+Z',
        can: (e) => e.can().undo(),
        run: (e) => {
          e.view.focus();
          e.commands.undo();
        },
      },
      {
        id: 'redo',
        label: 'Redo',
        icon: 'redo',
        keys: 'Ctrl+Y',
        can: (e) => e.can().redo(),
        run: (e) => {
          e.view.focus();
          e.commands.redo();
        },
      },
      { id: 'bold', label: 'Bold', icon: 'bold', keys: 'Ctrl+B', ...mark('bold') },
      { id: 'italic', label: 'Italic', icon: 'italic', keys: 'Ctrl+I', ...mark('italic') },
      { id: 'underline', label: 'Underline', icon: 'underline', keys: 'Ctrl+U', ...mark('underline') },
      { id: 'strike', label: 'Strikethrough', icon: 'strike', keys: 'Ctrl+Shift+X', ...mark('strike') },
      { id: 'code', label: 'Code', icon: 'code', keys: 'Ctrl+E', ...mark('code') },
      {
        id: 'highlight',
        label: 'Highlight',
        icon: 'highlight',
        keys: 'Ctrl+Shift+H',
        on: (e) => e.isActive('highlight'),
        can: (e) => e.can().toggleHighlight(),
        run: (e) => {
          e.view.focus();
          if (e.isActive('highlight')) e.commands.unsetHighlight();
          else e.commands.setHighlight({ color: last.highlight });
        },
      },
      {
        id: 'superscript',
        label: 'Superscript',
        icon: 'sup',
        keys: 'Ctrl+Shift+=',
        on: (e) => e.isActive('superscript'),
        can: (e) => e.can().toggleSuperscript(),
        run: (e) => {
          e.view.focus();
          e.chain().unsetSubscript().toggleSuperscript().run();
        },
      },
      {
        id: 'subscript',
        label: 'Subscript',
        icon: 'sub',
        keys: 'Ctrl+Shift+-',
        on: (e) => e.isActive('subscript'),
        can: (e) => e.can().toggleSubscript(),
        run: (e) => {
          e.view.focus();
          e.chain().unsetSuperscript().toggleSubscript().run();
        },
      },
      {
        id: 'keyTerm',
        label: 'Key term',
        icon: 'key',
        keys: 'Ctrl+Shift+K',
        on: (e) => e.isActive('bold') && e.isActive('highlight'),
        can: (e) => e.can().toggleBold(),
        run: (e) => {
          e.view.focus();
          if (e.isActive('bold') && e.isActive('highlight')) e.chain().unsetBold().unsetHighlight().run();
          else e.chain().setBold().setHighlight({ color: last.highlight }).run();
        },
      },
      {
        id: 'plain',
        label: 'Clear formatting',
        icon: 'eraser',
        can: (e) => !e.state.selection.empty,
        run: (e) => {
          e.view.focus();
          e.commands.unsetAllMarks();
        },
      },
      {
        id: 'text',
        label: 'Text',
        icon: 'paragraph',
        keys: 'Ctrl+Shift+0',
        on: (e) => e.isActive('paragraph') && !e.isActive('listItem') && !e.isActive('taskItem'),
        can: (e) => e.can().clearNodes(),
        run: (e) => {
          e.view.focus();
          e.commands.clearNodes();
        },
      },
      { id: 'heading1', label: 'Large heading', icon: 'heading', keys: 'Ctrl+Shift+1', ...heading(1) },
      { id: 'heading2', label: 'Medium heading', icon: 'heading', keys: 'Ctrl+Shift+2', ...heading(2) },
      { id: 'heading3', label: 'Small heading', icon: 'heading', keys: 'Ctrl+Shift+3', ...heading(3) },
      {
        id: 'bullets',
        label: 'Bullets',
        icon: 'bullets',
        keys: 'Ctrl+Shift+8',
        on: (e) => e.isActive('bulletList'),
        can: (e) => e.can().toggleBulletList(),
        run: (e) => {
          e.view.focus();
          e.commands.toggleBulletList();
        },
      },
      {
        id: 'numbers',
        label: 'Numbers',
        icon: 'numbers',
        keys: 'Ctrl+Shift+7',
        on: (e) => e.isActive('orderedList'),
        can: (e) => e.can().toggleOrderedList(),
        run: (e) => {
          e.view.focus();
          e.commands.toggleOrderedList();
        },
      },
      {
        id: 'todo',
        label: 'To-do',
        icon: 'todo',
        keys: 'Ctrl+Shift+9',
        on: (e) => e.isActive('taskList'),
        can: (e) => e.can().toggleTaskList(),
        run: (e) => {
          e.view.focus();
          e.commands.toggleTaskList();
        },
      },
      { id: 'tick', label: 'Tick the to-do', icon: 'todo', keys: 'Ctrl+Shift+Enter', ...ticking },
      {
        id: 'quote',
        label: 'Quote',
        icon: 'quote',
        on: (e) => e.isActive('blockquote'),
        can: (e) => e.can().toggleAround('blockquote'),
        run: (e) => {
          e.view.focus();
          e.commands.toggleAround('blockquote');
        },
      },
      {
        id: 'callout',
        label: 'Callout',
        icon: 'callout',
        on: (e) => e.isActive('callout'),
        can: (e) => e.can().toggleAround('callout'),
        run: (e) => {
          e.view.focus();
          e.commands.toggleAround('callout', { kind: 'note' });
        },
      },
      {
        id: 'codeBlock',
        label: 'Code block',
        icon: 'codeBlock',
        on: (e) => e.isActive('codeBlock'),
        can: (e) => e.can().toggleCodeBlock(),
        run: (e) => {
          e.view.focus();
          e.commands.toggleCodeBlock();
        },
      },
      {
        id: 'toggle',
        label: 'Hidden answer',
        icon: 'toggle',
        on: (e) => e.isActive('details'),
        can: (e) => e.can().toggleHidden(),
        run: (e) => {
          e.view.focus();
          e.commands.toggleHidden();
        },
      },
      {
        id: 'answers',
        label: 'Show or hide all answers',
        icon: 'eye',
        keys: 'Ctrl+Shift+A',
        on: (e) => allShown(e.state),
        can: (e) => answersIn(e.state.doc).length > 0,
        run: (e) => {
          e.view.focus();
          e.commands.toggleAnswers();
        },
      },
      {
        id: 'answerTables',
        label: 'Turn answer tables into hidden answers',
        icon: 'toggle',
        can: (e) => e.isEditable && answerTables(e.state.doc).length > 0,
        run: (e) => {
          e.view.focus();
          e.commands.turnAnswerTables();
        },
      },
      {
        id: 'divider',
        label: 'Divider',
        icon: 'divider',
        can: (e) => e.can().setHorizontalRule(),
        run: (e) => {
          e.view.focus();
          e.commands.setHorizontalRule();
        },
      },
      {
        id: 'table',
        label: 'Table',
        icon: 'table',
        can: (e) => e.can().insertTable(),
        run: (e) => {
          e.view.focus();
          e.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true });
        },
      },
      CONTENTS,
      {
        id: 'date',
        label: 'Date',
        icon: 'calendar',
        can: (e) => e.state.selection instanceof TextSelection,
        run: (e) => {
          e.view.focus();
          e.view.dispatch(closeHistory(e.state.tr).insertText(today()).scrollIntoView());
        },
      },
      {
        id: 'picture',
        label: 'Picture',
        icon: 'picture',
        can: (e) => e.isEditable,
        run: (e) => ask(e, 'picture'),
      },
      {
        id: 'file',
        label: 'File',
        icon: 'file',
        can: (e) => e.isEditable,
        run: (e) => ask(e, 'file'),
      },
      {
        id: 'recording',
        label: 'Recording',
        icon: 'mic',
        can: (e) => e.isEditable && !recordingNow.on,
        run: (e) => ask(e, 'recording'),
      },
      {
        id: 'tidy',
        label: 'Tidy up',
        icon: 'tidy',
        can: (e) => e.isEditable && tidyChange(e.state) !== null,
        run: (e) => {
          const tr = tidyChange(e.state);
          if (!tr) return;
          e.view.focus();
          e.view.dispatch(closeHistory(tr).scrollIntoView());
          e.view.dispatch(closeHistory(e.state.tr));
        },
      },
      {
        id: 'indent',
        label: 'Indent',
        icon: 'right',
        keys: 'Tab',
        can: (e) => e.can().sinkListItem(inList(e)),
        run: (e) => {
          e.view.focus();
          e.commands.sinkListItem(inList(e));
        },
      },
      {
        id: 'outdent',
        label: 'Outdent',
        icon: 'back',
        keys: 'Shift+Tab',
        can: (e) => e.can().liftListItem(inList(e)),
        run: (e) => {
          e.view.focus();
          e.commands.liftListItem(inList(e));
        },
      },
      {
        id: 'bigger',
        label: 'Bigger words',
        icon: 'textSize',
        keys: 'Ctrl+Shift+.',
        can: (e) => sizeAt(e) < 32,
        run: (e) => step(e, 1),
      },
      {
        id: 'smaller',
        label: 'Smaller words',
        icon: 'textSize',
        keys: 'Ctrl+Shift+,',
        can: (e) => sizeAt(e) > 12,
        run: (e) => step(e, -1),
      },
      {
        id: 'link',
        label: 'Link',
        icon: 'link',
        keys: 'Ctrl+Shift+L',
        on: (e) => e.isActive('link'),
        can: () => true,
        run: (e) => ask(e, 'link'),
      },
      {
        id: 'comment',
        label: 'Comment',
        icon: 'comment',
        keys: 'Ctrl+Shift+M',
        on: (e) => e.isActive('comment'),
        can: commentable,
        run: (e) => ask(e, 'comment'),
      },
      {
        id: 'drawing',
        label: 'Drawing',
        icon: 'drawing',
        can: (e) => e.isEditable,
        run: (e) => {
          const pos = placeForBox(e.state);
          e.view.dispatch(closeHistory(insertBox(e.state, pos)));
          e.view.dom.blur();
          e.commands.setPen({ on: true });
          (e.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
        },
      },
      {
        id: 'hideMarks',
        label: 'Hide pen marks',
        icon: 'eye',
        on: (e) => Boolean(penKey.getState(e.state)?.hide),
        can: (e) => Boolean(penKey.getState(e.state)?.hide) || hasPenMarks(e.state.doc),
        run: (e) => {
          keysBack(e);
          e.commands.setPen({ hide: !penKey.getState(e.state)?.hide });
        },
      },
      {
        id: 'clearMarks',
        label: 'Clear pen marks',
        icon: 'eraser',
        // Also while the pen is on; never in a note that is only read (the trash).
        can: (e) => e.options.editable === true && hasPenMarks(e.state.doc),
        run: (e) => {
          const tr = clearPenMarks(e.state);
          if (!tr) return;
          keysBack(e);
          e.view.dispatch(closeHistory(tr));
          e.view.dispatch(closeHistory(e.state.tr));
        },
      },
      {
        id: 'draw',
        label: 'Draw',
        icon: 'pen',
        keys: 'Ctrl+Shift+D',
        on: (e) => Boolean(penKey.getState(e.state)?.on),
        // A note in the trash is only read: the pen stays off there.
        can: (e) => e.options.editable === true,
        run: (e) => {
          const on = !penKey.getState(e.state)?.on;
          if (on) e.view.dom.blur();
          e.commands.setPen({ on });
        },
      },
      {
        id: 'fold',
        label: 'Fold this part',
        icon: 'toggle',
        keys: 'Ctrl+.',
        can: (e) => e.can().toggleFold(),
        run: (e) => {
          e.view.focus();
          e.commands.toggleFold();
        },
      },
    ] satisfies Command[]
  ).map((c) => [c.id, c]),
) as Record<CommandId, Command>;

/** These put something in at the caret. With a drawing box chosen they put it after the box, never over it. */
for (const id of [
  'bullets',
  'numbers',
  'todo',
  'quote',
  'callout',
  'codeBlock',
  'toggle',
  'divider',
  'table',
  'heading1',
  'heading2',
  'heading3',
] as const) {
  const { run } = COMMANDS[id];
  COMMANDS[id].run = (e) => {
    const tr = stepPastBox(e.state);
    if (tr) e.view.dispatch(tr);
    run(e);
  };
}

/** The editor's keys, made from the list above. Tab is left to the lists and tables themselves. */
export const Keys = Extension.create({
  name: 'keys',
  priority: 1000,
  addKeyboardShortcuts() {
    const own = Object.values(COMMANDS).filter((c) => c.keys?.startsWith('Ctrl+'));
    return Object.fromEntries(
      own.map((c) => [
        (c.keys as string).replace('Ctrl+', 'Mod-').replace('Shift+', 'Shift-'),
        () => {
          if (!c.can(this.editor)) return true;
          c.run(this.editor);
          return true;
        },
      ]),
    );
  },
});
