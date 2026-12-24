/* The small bar over chosen words. It waits until the mouse button is up, so it never
   gets in the way of choosing, and it is gone as soon as the choice is. */

import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom';
import { posToDOMRect, type Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { COMMANDS } from '../../editor/commands/registry';
import { penKey } from '../../editor/pen/penLayer';
import { Stepper } from '../ui/controls';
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
  return chosen && !pressing ? <Bar editor={editor} from={chosen.from} to={chosen.to} /> : null;
}

function Bar({ editor, from, to }: { editor: Editor; from: number; to: number }) {
  const box = useRef<HTMLDivElement>(null);
  const tools = useTools(editor);
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const at = { getBoundingClientRect: () => posToDOMRect(editor.view, from, to), contextElement: editor.view.dom };
    return autoUpdate(at, el, () => {
      void computePosition(at, el, {
        placement: 'top',
        strategy: 'fixed',
        middleware: [offset(8), flip({ padding: 96 }), shift({ padding: 12 })],
      }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' }));
    });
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
    </div>
  );
}
