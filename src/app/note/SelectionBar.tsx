/* The small bar over chosen words. It waits until the mouse button is up, so it never
   gets in the way of choosing, and it is gone as soon as the choice is. */

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { posToDOMRect, type Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COMMANDS } from '../../editor/commands/registry';
import { penKey } from '../../editor/pen/penLayer';
import { done } from '../state/actions';
import { useHelper, useReady } from '../state/helper';
import { library } from '../state/library';
import { flushAll } from '../state/savers';
import { shown } from '../state/shown';
import { IconButton, Stepper } from '../ui/controls';
import { Popover, useMenu } from '../ui/layers';
import { Menu } from '../ui/Menu';
import { openHelper } from './helperOpen';
import { HighlightTool, Tool, useTools, type Tools } from './Toolbar';

export function SelectionBar({ editor }: { editor: Editor }) {
  const chosen = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection } = e.state;
      const words =
        selection instanceof TextSelection && !selection.empty && e.isFocused && !penKey.getState(e.state)?.on;
      return words ? { from: selection.from, to: selection.to } : null;
    },
  });
  const [pressing, setPressing] = useState(false);
  useEffect(() => {
    const down = () => setPressing(true);
    const up = () => setPressing(false);
    editor.view.dom.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    return () => {
      editor.view.dom.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
    };
  }, [editor]);
  // While the helper is asked about words, the bar would stand in its way.
  const asking = useHelper((s) => s.box !== null);
  return chosen && !pressing && !asking ? <Bar editor={editor} from={chosen.from} to={chosen.to} /> : null;
}

function Bar({ editor, from, to }: { editor: Editor; from: number; to: number }) {
  const box = useRef<HTMLDivElement>(null);
  const tools = useTools(editor);
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const at = { getBoundingClientRect: () => posToDOMRect(editor.view, from, to), contextElement: editor.view.dom };
    const place = () => {
      void computePosition(at, el, {
        placement: 'top',
        strategy: 'fixed',
        middleware: [offset(8), flip({ padding: 96 }), shift({ padding: 12 })],
      }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' }));
    };
    // The frame of a wide table scrolls inside the note, where the words are not watched from outside.
    const { dom } = editor.view;
    dom.addEventListener('scroll', place, true);
    const stop = autoUpdate(at, el, place);
    return () => {
      dom.removeEventListener('scroll', place, true);
      stop();
    };
  }, [editor, from, to]);
  const tool = (id: 'bold' | 'italic' | 'underline' | 'strike' | 'keyTerm' | 'superscript' | 'subscript' | 'link') => (
    <Tool editor={editor} id={id} on={tools[id as keyof Tools] as boolean} />
  );
  return (
    <div
      ref={box}
      className="layer select-bar"
      role="toolbar"
      aria-label="Chosen words"
      style={{ position: 'fixed', visibility: 'hidden' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="tool-group">
        {tool('bold')}
        {tool('italic')}
        {tool('underline')}
        {tool('strike')}
      </div>
      <div className="tool-group">
        <HighlightTool editor={editor} tools={tools} />
        {tool('keyTerm')}
      </div>
      <div className="tool-group">
        <Stepper
          value={tools.size}
          label="Text size"
          onStep={(by) => COMMANDS[by > 0 ? 'bigger' : 'smaller'].run(editor)}
          can={(by) => COMMANDS[by > 0 ? 'bigger' : 'smaller'].can(editor)}
        />
      </div>
      <div className="tool-group">
        {tool('superscript')}
        {tool('subscript')}
      </div>
      <div className="tool-group">
        {tool('link')}
        <Tool
          editor={editor}
          id="comment"
          on={tools.comment as boolean}
          disabled={!COMMANDS.comment.can(editor)}
          why="Code takes no comment"
        />
      </div>
      <div className="tool-group">
        <AskButton editor={editor} />
        <More editor={editor} from={from} to={to} />
      </div>
    </div>
  );
}

/** Only with a key and switched on: else no trace of the helper. */
function AskButton({ editor }: { editor: Editor }) {
  if (!useReady()) return null;
  return (
    <IconButton
      icon="sparkle"
      label="Ask about these words"
      keys="Ctrl+J"
      small
      onClick={() => shown.note && openHelper(editor, shown.note.id, false)}
    />
  );
}

/** The chosen words as a task that knows its note. Every word is kept; nothing of the note changes. */
export async function makeTask(editor: Editor, from: number, to: number): Promise<void> {
  const words = editor.state.doc
    .textBetween(from, to, ' ', (node) => String(node.attrs.label ?? node.attrs.title ?? ' '))
    .replace(/\s+/g, ' ')
    .trim();
  const note = shown.note?.id;
  if (!words || !note) return;
  // A note typed a moment ago is written first, so that the task never names one that is not there.
  await flushAll();
  const task = await library.addTask(words, null, note);
  await done('Task made', () => library.removeTask(task.id));
}

function More({ editor, from, to }: { editor: Editor; from: number; to: number }) {
  const menu = useMenu();
  return (
    <>
      <IconButton icon="more" label="More for these words" small onClick={menu.toggle} aria-haspopup="menu" />
      {menu.anchor && (
        <Popover at={menu.anchor} onClose={menu.close}>
          <Menu
            label="These words"
            className="menu-small"
            sections={[
              {
                rows: [
                  {
                    icon: 'task',
                    label: 'Make a task',
                    onPick: () => {
                      menu.close();
                      void makeTask(editor, from, to);
                    },
                  },
                ],
              },
            ]}
          />
        </Popover>
      )}
    </>
  );
}
