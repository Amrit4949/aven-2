/* One row of tools. What does not fit goes into the "More" menu, the groups of the lowest rank first. */

import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { COMMANDS, last, sizeAt, type CommandId } from '../../editor/commands/registry';
import { useWeb } from '../files-in/web';
import { HIGHLIGHTS } from '../../editor/schema/marks';
import { Button, IconButton, Stepper } from '../ui/controls';
import { Menu, type MenuRow } from '../ui/Menu';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';

const SHOWN: CommandId[] = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'highlight',
  'superscript',
  'subscript',
  'keyTerm',
  'bullets',
  'numbers',
  'todo',
  'quote',
  'callout',
  'codeBlock',
  'toggle',
  'answers',
  'heading1',
  'heading2',
  'heading3',
  'link',
  'comment',
  'draw',
];
const BLOCKS: CommandId[] = ['text', 'heading1', 'heading2', 'heading3', 'quote', 'callout', 'codeBlock'];
const INSERT: CommandId[] = [
  'picture',
  'video',
  'file',
  'recording',
  'table',
  'drawing',
  'toggle',
  'callout',
  'todo',
  'codeBlock',
  'divider',
  'contents',
  'link',
  'date',
];
export const HL_NAMES: Record<string, string> = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
  orange: 'Orange',
};

/** Which buttons are lit, and the size at the caret. */
export function useTools(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      ...(Object.fromEntries(SHOWN.map((id) => [id, COMMANDS[id].on?.(e) ?? false])) as Partial<
        Record<CommandId, boolean>
      >),
      answerable: COMMANDS.answers.can(e),
      undoable: e.can().undo(),
      redoable: e.can().redo(),
      size: sizeAt(e),
      table: e.isActive('table'),
      hl: (e.getAttributes('highlight').color as string | undefined) ?? null,
    }),
  });
}
export type Tools = ReturnType<typeof useTools>;

export function Tool({
  editor,
  id,
  on,
  disabled,
  why,
}: {
  editor: Editor;
  id: CommandId;
  on?: boolean | undefined;
  disabled?: boolean;
  /** What the tip says while the tool cannot act. */
  why?: string;
}) {
  const c = COMMANDS[id];
  return (
    <IconButton
      icon={c.icon}
      label={c.label}
      {...(c.keys ? { keys: c.keys } : {})}
      {...(on === undefined ? {} : { on })}
      disabled={disabled}
      {...(disabled && why ? { 'data-tip': why } : {})}
      onClick={() => c.run(editor)}
    />
  );
}
/** Why a tool of the More menu cannot act now. In the row it is greyed the same way. */
const WHY: Partial<Record<CommandId, string>> = {
  undo: 'Nothing to take back',
  redo: 'Nothing was taken back',
  answers: 'This note has no hidden answers',
  bigger: 'It is as large as it can be',
  smaller: 'It is as small as it can be',
  recording: 'A recording is running',
};
export const rowsOf = (editor: Editor, ids: CommandId[], done: () => void, tools?: Tools): MenuRow[] =>
  ids.map((id) => {
    const c = COMMANDS[id];
    return {
      icon: c.icon,
      label: c.label,
      wrap: true,
      ...(c.keys ? { keys: c.keys } : {}),
      ...(tools?.[id as keyof Tools] ? { on: true } : {}),
      ...(WHY[id] && !c.can(editor) ? { off: true, why: WHY[id] } : {}),
      onPick: () => {
        c.run(editor);
        done();
      },
    };
  });

/** The highlighter: a press uses the last colour, the arrow offers the others. */
export function HighlightTool({ editor, tools }: { editor: Editor; tools: Tools }) {
  const menu = useMenu();
  const [colour, setColour] = useState(last.highlight);
  const pick = (c: string) => {
    last.highlight = c;
    setColour(c);
    editor.view.focus();
    editor.commands.setHighlight({ color: c });
    menu.close();
  };
  return (
    <span className="split">
      <IconButton
        icon="highlight"
        label="Highlight"
        keys="Ctrl+Shift+H"
        on={Boolean(tools.highlight)}
        onClick={() => COMMANDS.highlight.run(editor)}
      />
      <i className="split-colour" style={{ background: `var(--hl-${tools.hl ?? colour})` }} />
      <button
        type="button"
        className="split-more"
        aria-label="Highlight colours"
        data-tip="Highlight colours"
        aria-expanded={menu.isOpen}
        onClick={menu.toggle}
      >
        <Icon name="down" size={14} />
      </button>
      {menu.anchor && (
        <Popover at={menu.anchor} onClose={menu.close} placement="bottom">
          <Menu
            label="Highlight colours"
            className="menu-small"
            sections={[
              {
                rows: HIGHLIGHTS.map((c) => ({
                  label: HL_NAMES[c] as string,
                  swatch: `var(--hl-${c})`,
                  on: tools.hl === c,
                  onPick: () => pick(c),
                })),
              },
              {
                rows: [
                  {
                    label: 'No highlight',
                    icon: 'close',
                    onPick: () => {
                      editor.view.focus();
                      editor.commands.unsetHighlight();
                      menu.close();
                    },
                  },
                ],
              },
            ]}
          />
        </Popover>
      )}
    </span>
  );
}

/** Which groups fit: while the row is too narrow, the one of the lowest rank leaves it. */
export function useFit(ranks: number[]) {
  const box = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const key = ranks.join();
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const order = key.split(',').map(Number);
    const widths: number[] = [];
    const measure = () => {
      [...el.children].forEach((k, i) => {
        const w = (k as HTMLElement).offsetWidth;
        if (w) widths[i] = w;
      });
      const out = new Set<number>();
      let used = order.reduce((sum, _, i) => sum + (widths[i] ?? 0), 0);
      for (const i of order.map((_, n) => n).sort((x, y) => order[x]! - order[y]!)) {
        if (used <= el.clientWidth) break;
        out.add(i);
        used -= widths[i] ?? 0;
      }
      setHidden((now) => (now.size === out.size && [...out].every((i) => now.has(i)) ? now : out));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    void document.fonts.ready.then(measure);
    return () => watch.disconnect();
  }, [key]);
  return { box, hidden };
}

export function Toolbar({ editor }: { editor: Editor }) {
  const tools = useTools(editor);
  const insert = useMenu();
  const block = useMenu();
  const more = useMenu();
  const tool = (id: CommandId) => <Tool editor={editor} id={id} on={tools[id as keyof Tools] as boolean} />;
  const kind = BLOCKS.find((id) => id !== 'text' && tools[id as keyof Tools]);
  // The higher the rank, the longer a group stays in the row.
  const groups: { node: ReactNode; rows: CommandId[]; rank: number }[] = [
    {
      rank: 1,
      rows: ['undo', 'redo'],
      node: (
        <>
          <Tool editor={editor} id="undo" disabled={!tools.undoable} />
          <Tool editor={editor} id="redo" disabled={!tools.redoable} />
        </>
      ),
    },
    {
      rank: 10,
      rows: BLOCKS,
      node: (
        <button
          type="button"
          className="tool-text"
          aria-haspopup="menu"
          aria-expanded={block.isOpen}
          onClick={block.toggle}
        >
          <span>{kind ? COMMANDS[kind].label : 'Text'}</span>
          <Icon name="down" size={14} />
        </button>
      ),
    },
    {
      rank: 2,
      rows: ['bigger', 'smaller'],
      node: (
        <Stepper
          value={tools.size}
          label="Text size"
          onStep={(by) => COMMANDS[by > 0 ? 'bigger' : 'smaller'].run(editor)}
          can={(by) => COMMANDS[by > 0 ? 'bigger' : 'smaller'].can(editor)}
        />
      ),
    },
    {
      rank: 9,
      rows: ['bold', 'italic', 'underline', 'strike'],
      node: (
        <>
          {tool('bold')}
          {tool('italic')}
          {tool('underline')}
          {tool('strike')}
        </>
      ),
    },
    {
      rank: 8,
      rows: ['highlight', 'keyTerm'],
      node: (
        <>
          <HighlightTool editor={editor} tools={tools} />
          {tool('keyTerm')}
        </>
      ),
    },
    {
      rank: 3,
      rows: ['superscript', 'subscript'],
      node: (
        <>
          {tool('superscript')}
          {tool('subscript')}
        </>
      ),
    },
    {
      rank: 7,
      rows: ['bullets', 'numbers', 'todo'],
      node: (
        <>
          {tool('bullets')}
          {tool('numbers')}
          {tool('todo')}
        </>
      ),
    },
    {
      rank: 6,
      rows: ['link', 'toggle', 'answers'],
      node: (
        <>
          {tool('link')}
          {tool('toggle')}
          <Tool
            editor={editor}
            id="answers"
            on={tools.answers as boolean}
            disabled={!tools.answerable}
            why={WHY.answers as string}
          />
        </>
      ),
    },
    {
      rank: 4,
      rows: ['quote', 'code'],
      node: (
        <>
          {tool('quote')}
          {tool('code')}
        </>
      ),
    },
  ];
  const { box, hidden: out } = useFit(groups.map((g) => g.rank));
  const hidden = groups.filter((_, i) => out.has(i)).flatMap((g) => g.rows);
  return (
    <div className="toolbar" role="toolbar" aria-label="Writing tools" onMouseDown={(e) => e.preventDefault()}>
      <Button kind="quiet" icon="plus" label="Insert" aria-haspopup="menu" onClick={insert.toggle} />
      <div className="tool-groups" ref={box}>
        {groups.map((g, i) => (
          <div className="tool-group" hidden={out.has(i)} key={g.rows[0]}>
            {g.node}
          </div>
        ))}
      </div>
      <IconButton icon="more" label="More tools" onClick={more.toggle} />
      <span className="tool-end">
        <Button kind="quiet" icon="pen" label="Draw" onClick={() => COMMANDS.draw.run(editor)} />
      </span>
      {insert.anchor && (
        <Popover at={insert.anchor} onClose={insert.close}>
          <Menu
            label="Insert"
            sections={[
              { rows: rowsOf(editor, INSERT, insert.close) },
              // Not a writing command: it makes a note of its own.
              {
                rows: [
                  {
                    id: 'web',
                    icon: 'globe',
                    label: 'Bring in a web page',
                    onPick: () => {
                      insert.close();
                      useWeb.getState().open();
                    },
                  },
                ],
              },
            ]}
          />
        </Popover>
      )}
      {block.anchor && (
        <Popover at={block.anchor} onClose={block.close}>
          <Menu label="Kind of text" sections={[{ rows: rowsOf(editor, BLOCKS, block.close, tools) }]} />
        </Popover>
      )}
      {more.anchor && (
        <Popover at={more.anchor} onClose={more.close} placement="bottom-end">
          <Menu
            label="More tools"
            sections={[
              ...(hidden.length ? [{ rows: rowsOf(editor, hidden, more.close, tools) }] : []),
              {
                rows: [
                  {
                    icon: 'tidy',
                    label: 'Tidy up',
                    off: !COMMANDS.tidy.can(editor),
                    why: 'Nothing chosen here looks broken',
                    onPick: () => {
                      COMMANDS.tidy.run(editor);
                      more.close();
                    },
                  },
                ],
              },
            ]}
          />
        </Popover>
      )}
    </div>
  );
}
