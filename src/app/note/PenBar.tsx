/* While drawing, the pen's tools take the place of the writing tools. Escape or Done goes back. */

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useEffect, type ReactNode } from 'react';
import { COMMANDS } from '../../editor/commands/registry';
import { penKey, type PenState } from '../../editor/pen/penLayer';
import { PEN_COLOURS } from '../../editor/schema/marks';
import { useApp } from '../state/app';
import { Button, IconButton, Switch } from '../ui/controls';
import { Popover, useLayer, useMenu } from '../ui/layers';
import { useFit } from './Toolbar';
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

/** "Hide pen marks", or "Clear pen marks", greyed where there is nothing for it. What takes all marks off says so in
    words: as an icon it was the eraser's. */
function Marks({ editor, clear }: { editor: Editor; clear?: boolean }) {
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      hidden: COMMANDS.hideMarks.on!(e),
      hide: COMMANDS.hideMarks.can(e),
      clear: COMMANDS.clearMarks.can(e),
    }),
  });
  const none = 'There are no pen marks on the words or pictures';
  if (clear)
    return (
      <Button
        kind="danger"
        label={COMMANDS.clearMarks.label}
        disabled={!can.clear}
        {...(can.clear ? {} : { 'data-tip': none })}
        onClick={() => COMMANDS.clearMarks.run(editor)}
      />
    );
  return (
    <IconButton
      icon={COMMANDS.hideMarks.icon}
      label={COMMANDS.hideMarks.label}
      on={can.hidden}
      disabled={!can.hide}
      {...(can.hide ? {} : { 'data-tip': none })}
      onClick={() => COMMANDS.hideMarks.run(editor)}
    />
  );
}

export function PenBar({ editor }: { editor: Editor }) {
  const pen = useEditorState({ editor, selector: ({ editor: e }) => penKey.getState(e.state) as PenState });
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ undo: COMMANDS.undo.can(e), redo: COMMANDS.redo.can(e) }),
  });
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
  const more = useMenu();
  // The higher the rank, the longer a group stays in the row. What does not fit is under "More".
  const groups: { key: string; rank: number; className?: string; radio?: string; node: ReactNode }[] = [
    {
      key: 'tools',
      rank: 10,
      node: (
        <>
          <IconButton icon="pen" label="Pen" on={pen.tool === 'pen'} onClick={() => set({ tool: 'pen' })} />
          <IconButton icon="marker" label="Highlighter" on={marker} onClick={() => set({ tool: 'highlighter' })} />
          <IconButton icon="eraser" label="Eraser" on={pen.tool === 'eraser'} onClick={() => set({ tool: 'eraser' })} />
        </>
      ),
    },
    {
      key: 'colours',
      rank: 8,
      radio: 'Colour',
      node: colours.map((c) => (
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
      )),
    },
    {
      key: 'thickness',
      rank: 5,
      radio: 'Thickness',
      node: ([1, 2, 3] as const).map((n) => (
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
      )),
    },
    {
      key: 'smart',
      rank: 3,
      className: 'pen-smart',
      node: (
        <>
          <Switch
            on={pen.smart}
            label="Smart lines"
            onToggle={(smart) => {
              set({ smart });
              setLook({ penSmart: smart });
            }}
          />
          <span data-tip="A line under words becomes a real underline, a loop becomes a ring">Smart lines</span>
        </>
      ),
    },
    { key: 'marks', rank: 4, node: <Marks editor={editor} /> },
    {
      key: 'undo',
      rank: 9,
      node: (
        <>
          <IconButton
            icon="undo"
            label="Undo"
            keys="Ctrl+Z"
            off={!can.undo && 'There is nothing to undo'}
            onClick={() => COMMANDS.undo.run(editor)}
          />
          <IconButton
            icon="redo"
            label="Redo"
            keys="Ctrl+Y"
            off={!can.redo && 'There is nothing to redo'}
            onClick={() => COMMANDS.redo.run(editor)}
          />
        </>
      ),
    },
    { key: 'clear', rank: 2, node: <Marks editor={editor} clear /> },
  ];
  const { box, hidden: out } = useFit(groups.map((g) => g.rank));
  const group = (g: (typeof groups)[number], hidden: boolean) => (
    <div
      key={g.key}
      className={g.className ? `tool-group ${g.className}` : 'tool-group'}
      hidden={hidden}
      {...(g.radio ? { role: 'radiogroup', 'aria-label': g.radio } : {})}
    >
      {g.node}
    </div>
  );
  return (
    <div className="toolbar pen-bar" role="toolbar" aria-label="Pen tools">
      <div className="tool-groups" ref={box}>
        {groups.map((g, i) => group(g, out.has(i)))}
      </div>
      {/* Its room is kept also while it is not there, so that the fit does not change with it. */}
      <span className="pen-more-place">
        {out.size > 0 && <IconButton icon="more" label="More pen tools" onClick={more.toggle} />}
      </span>
      <span className="tool-end">
        <Button kind="secondary" label="Done" onClick={() => set({ on: false })} />
      </span>
      {more.anchor && out.size > 0 && (
        <Popover at={more.anchor} onClose={more.close} placement="bottom-end">
          <div className="box pen-more">{groups.filter((_, i) => out.has(i)).map((g) => group(g, false))}</div>
        </Popover>
      )}
    </div>
  );
}
