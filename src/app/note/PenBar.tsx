/* While drawing, the pen's tools take the place of the writing tools. Escape or Done goes back. */

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useEffect } from 'react';
import { COMMANDS } from '../../editor/commands/registry';
import { penKey, type PenState } from '../../editor/pen/penLayer';
import { PEN_COLOURS } from '../../editor/schema/marks';
import { useApp } from '../state/app';
import { Button, IconButton, Switch } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { keyName } from '../../shared/text/keyName';

const COLOUR_NAMES: Record<string, string> = {
  red: 'Red',
  blue: 'Blue',
  green: 'Green',
  yellow: 'Yellow',
  ink: 'Black',
  pink: 'Pink',
  orange: 'Orange',
};

/** The page takes no keys while the pen is on, so the few that a drawing hand needs are heard here. */
const PEN_KEYS = new Map([COMMANDS.undo, COMMANDS.redo, COMMANDS.draw].map((c) => [c.keys?.toLowerCase(), c]));
function usePenKeys(editor: Editor): void {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const command = PEN_KEYS.get(keyName(e));
      if (!command || e.defaultPrevented) return; // the key that switched the pen on is not heard a second time
      e.preventDefault();
      command.run(editor);
    };
    window.addEventListener('keydown', down);
    return () => {
      window.removeEventListener('keydown', down);
      if (!editor.isDestroyed) editor.view.focus();
    };
  }, [editor]);
}

/** "Hide pen marks" and "Clear pen marks", greyed where there is nothing for them. */
function Marks({ editor }: { editor: Editor }) {
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      hidden: COMMANDS.hideMarks.on!(e),
      hide: COMMANDS.hideMarks.can(e),
      clear: COMMANDS.clearMarks.can(e),
    }),
  });
  const none = 'There are no pen marks on the words or pictures';
  return (
    <>
      <IconButton
        icon={COMMANDS.hideMarks.icon}
        label={COMMANDS.hideMarks.label}
        on={can.hidden}
        disabled={!can.hide}
        {...(can.hide ? {} : { 'data-tip': none })}
        onClick={() => COMMANDS.hideMarks.run(editor)}
      />
      <IconButton
        icon={COMMANDS.clearMarks.icon}
        label={COMMANDS.clearMarks.label}
        disabled={!can.clear}
        {...(can.clear ? {} : { 'data-tip': none })}
        onClick={() => COMMANDS.clearMarks.run(editor)}
      />
    </>
  );
}

export function PenBar({ editor }: { editor: Editor }) {
  const pen = useEditorState({ editor, selector: ({ editor: e }) => penKey.getState(e.state) as PenState });
  const setLook = useApp((s) => s.setLook);
  const smartLines = useApp((s) => s.look.penSmart);
  const set = (next: Partial<PenState>) => editor.commands.setPen(next);
  // The choice kept for this computer, here and in Settings, is the pen's from its first stroke.
  useEffect(() => {
    editor.commands.setPen({ smart: smartLines });
  }, [editor, smartLines]);
  useLayer(() => set({ on: false }));
  usePenKeys(editor);
  const marker = pen.tool === 'highlighter';
  const colours = marker ? ['yellow', 'green', 'blue', 'pink'] : PEN_COLOURS;
  const chosen = marker ? pen.mark : pen.color;
  return (
    <div className="toolbar pen-bar" role="toolbar" aria-label="Pen tools">
      <div className="tool-group">
        <IconButton icon="pen" label="Pen" on={pen.tool === 'pen'} onClick={() => set({ tool: 'pen' })} />
        <IconButton icon="marker" label="Highlighter" on={marker} onClick={() => set({ tool: 'highlighter' })} />
        <IconButton icon="eraser" label="Eraser" on={pen.tool === 'eraser'} onClick={() => set({ tool: 'eraser' })} />
      </div>
      <div className="tool-group" role="radiogroup" aria-label="Colour">
        {colours.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={chosen === c}
            aria-label={COLOUR_NAMES[c]}
            data-tip={COLOUR_NAMES[c]}
            className="pen-colour"
            onClick={() => set(marker ? { mark: c } : { color: c, tool: 'pen' })}
          >
            <i style={{ background: `var(--${marker ? 'hl' : 'pen'}-${c})` }} />
          </button>
        ))}
      </div>
      <div className="tool-group" role="radiogroup" aria-label="Thickness">
        {([1, 2, 3] as const).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={pen.size === n}
            aria-label={['Thin', 'Medium', 'Thick'][n - 1]}
            data-tip={['Thin', 'Medium', 'Thick'][n - 1]}
            className="pen-colour"
            onClick={() => set({ size: n })}
          >
            <i style={{ width: 3 + n * 3, height: 3 + n * 3, background: 'currentColor' }} />
          </button>
        ))}
      </div>
      <div className="tool-group pen-smart">
        <Switch
          on={pen.smart}
          label="Smart lines"
          onToggle={(smart) => {
            set({ smart });
            setLook({ penSmart: smart });
          }}
        />
        <span data-tip="A line under words becomes a real underline, a loop becomes a ring">Smart lines</span>
      </div>
      <div className="tool-group">
        <Marks editor={editor} />
      </div>
      <div className="tool-group">
        <IconButton icon="undo" label="Undo" keys="Ctrl+Z" onClick={() => COMMANDS.undo.run(editor)} />
        <IconButton icon="redo" label="Redo" keys="Ctrl+Y" onClick={() => COMMANDS.redo.run(editor)} />
      </div>
      <span className="tool-end">
        <Button kind="secondary" label="Done" onClick={() => set({ on: false })} />
      </span>
    </div>
  );
}
