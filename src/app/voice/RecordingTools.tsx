/* Around the recordings of the open note: "Insert, Recording", and the menu behind a player's ⋯. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { useEffect, useRef, useState } from 'react';
import type { Ask } from '../../editor/commands/registry';
import type { RecordingAsk } from '../../editor/plugins/recordingView';
import * as actions from '../note/pictureActions';
import { Button } from '../ui/controls';
import { Menu } from '../ui/Menu';
import { Popover } from '../ui/layers';
import { start } from './recorder';

export function RecordingTools({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [menu, setMenu] = useState<RecordingAsk | null>(null);
  const [renaming, setRenaming] = useState<RecordingAsk | null>(null);
  useEffect(() => {
    const el = editor.view.dom;
    const insert = (e: Event) => {
      if ((e as CustomEvent<Ask>).detail === 'recording') void start();
    };
    const ask = (e: Event) => setMenu((e as CustomEvent<RecordingAsk>).detail);
    el.addEventListener('note-ask', insert);
    el.addEventListener('recording-ask', ask);
    return () => {
      el.removeEventListener('note-ask', insert);
      el.removeEventListener('recording-ask', ask);
    };
  }, [editor]);

  // The keys go back to the note first: where they were in no field, Ctrl+Z after it would take nothing back.
  const pick = (act: (of: RecordingAsk) => void) => () => {
    const of = menu!;
    setMenu(null);
    if (!readOnly) editor.view.focus();
    act(of);
  };
  return (
    <>
      {menu && (
        <Popover at={menu.at} onClose={() => setMenu(null)}>
          <Menu
            label="Recording"
            sections={[
              {
                rows: [
                  ...(menu.play
                    ? [{ icon: 'play' as const, label: 'Play or pause', onPick: pick((of) => of.play!()) }]
                    : []),
                  ...(readOnly ? [] : [{ icon: 'note' as const, label: 'Rename', onPick: pick(setRenaming) }]),
                  {
                    icon: 'bringIn' as const,
                    label: 'Save as…',
                    onPick: pick((of) => void actions.saveAs(of.id, of.name)),
                  },
                ],
              },
              ...(readOnly
                ? []
                : [
                    {
                      rows: [
                        {
                          icon: 'trash' as const,
                          label: 'Delete',
                          danger: true,
                          onPick: pick((of) => actions.remove(editor, of.pos, of.id)),
                        },
                      ],
                    },
                  ]),
            ]}
          />
        </Popover>
      )}
      {renaming && <Rename editor={editor} of={renaming} close={() => setRenaming(null)} />}
    </>
  );
}

/** Only the name changes: one step of undo. */
function Rename({ editor, of, close }: { editor: Editor; of: RecordingAsk; close: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const done = () => {
    close();
    editor.view.focus();
  };
  const save = () => {
    const name = field.current?.value.trim();
    const node = editor.state.doc.nodeAt(of.pos);
    if (name && name !== of.name && node?.type.name === 'recording' && node.attrs.id === of.id) {
      actions.choose(editor, of.pos);
      const tr = closeHistory(editor.state.tr).setNodeMarkup(of.pos, null, { ...node.attrs, name }, node.marks);
      editor.view.dispatch(tr);
      editor.view.dispatch(closeHistory(editor.state.tr));
    }
    done();
  };
  return (
    <Popover at={of.at} onClose={close} onEscape={done}>
      <form
        className="box"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="field">
          <input
            ref={(el) => {
              if (el && !field.current) {
                field.current = el;
                el.focus();
                el.select();
              }
            }}
            defaultValue={of.name}
            aria-label="Name of the recording"
          />
        </div>
        <Button kind="primary" label="Rename" type="submit" />
      </form>
    </Popover>
  );
}
