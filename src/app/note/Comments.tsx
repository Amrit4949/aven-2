/* Comments on words: the box that takes a new one, and the one that shows those on the word that was pressed.
   Also the dotted line: only words with a comment that is still open have one. */

import { posToDOMRect, type Editor } from '@tiptap/core';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Ask } from '../../editor/commands/registry';
import { penKey } from '../../editor/pen/penLayer';
import type { NoteComment } from '../../main/library/library';
import { Button } from '../ui/controls';
import { Popover, type Anchor } from '../ui/layers';
import { addComment, finish, onDay, useComments, wordsAt, write } from './commentRows';
import { TypedField, useTyped } from './typed';

type Box =
  | { kind: 'new'; from: number; to: number; quote: string }
  | { kind: 'show'; from: number; to: number; ids: string[] }
  | { kind: 'edit'; from: number; to: number; row: NoteComment };

const anchorAt = (editor: Editor, { from, to }: { from: number; to: number }): Anchor => ({
  getBoundingClientRect: () => posToDOMRect(editor.view, from, Math.min(to, editor.state.doc.content.size)),
  contextElement: editor.view.dom,
});

export function Comments({ editor, noteId, readOnly }: { editor: Editor; noteId: string; readOnly: boolean }) {
  const rows = useComments(noteId) ?? [];
  const [box, setBox] = useState<Box | null>(null);
  const close = () => setBox(null);

  useEffect(() => {
    const el = editor.view.dom;
    const ask = (e: Event) => {
      if ((e as CustomEvent<Ask>).detail !== 'comment') return;
      const { from, to } = editor.state.selection;
      // At once: the box must have the caret before the next key, which would else write over the chosen words.
      // At once: the box must have the caret before the next key, which would else write over the chosen words.
      flushSync(() => setBox({ kind: 'new', from, to, quote: wordsAt(editor, from, to) }));
    };
    const press = (e: MouseEvent) => {
      // A drag that chooses words is not a press, and under the pen nothing is pressed.
      if (!editor.state.selection.empty || penKey.getState(editor.state)?.on) return;
      const first = (e.target as Element).closest?.('[data-comment]');
      if (!first) return;
      const ids: string[] = [];
      for (
        let at: Element | null = first;
        at && el.contains(at);
        at = at.parentElement?.closest('[data-comment]') ?? null
      )
        ids.push(at.getAttribute('data-comment') as string);
      const from = editor.view.posAtDOM(first, 0);
      setBox({ kind: 'show', from, to: editor.view.posAtDOM(first, first.childNodes.length), ids });
    };
    // Typing goes on in the note: what was only being looked at makes way.
    const typing = () => setBox((b) => (b?.kind === 'show' ? null : b));
    el.addEventListener('note-ask', ask);
    el.addEventListener('click', press);
    editor.on('update', typing);
    return () => {
      el.removeEventListener('note-ask', ask);
      el.removeEventListener('click', press);
      editor.off('update', typing);
    };
  }, [editor]);

  const lines = rows
    .filter((r) => r.doneAt === null)
    .map((r) => `.note-view .note [data-comment="${CSS.escape(r.id)}"]`)
    .join(',');
  const shown = box?.kind === 'show' ? rows.filter((r) => r.doneAt === null && box.ids.includes(r.id)) : [];
  const back = () => {
    close();
    editor.view.focus();
  };
  return (
    <>
      {lines && <style>{`${lines}{border-bottom-color:var(--select)}`}</style>}
      {box?.kind === 'new' && (
        <Writing
          key={`${box.from}:${box.to}`}
          at={anchorAt(editor, box)}
          initial=""
          keep={(text) => addComment(editor, noteId, box, text)}
          close={back}
        />
      )}
      {box?.kind === 'edit' && (
        <Writing
          key={box.row.id}
          at={anchorAt(editor, box)}
          initial={box.row.text}
          keep={(text) => write({ noteId, id: box.row.id, quote: box.row.quote, text })}
          close={back}
        />
      )}
      {box?.kind === 'show' && shown.length > 0 && (
        <Popover at={anchorAt(editor, box)} onClose={close}>
          <div className="box comment-box">
            {shown.map((row) => (
              <div className="comment" key={row.id}>
                <p>{row.text}</p>
                <div className="comment-foot">
                  <span>{onDay(row.createdAt)}</span>
                  {!readOnly && (
                    <>
                      <Button kind="quiet" label="Edit" onClick={() => setBox({ ...box, kind: 'edit', row })} />
                      <Button
                        kind="quiet"
                        label="Done"
                        onClick={() => {
                          finish(row.id, true);
                          if (shown.length === 1) back();
                        }}
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

function Writing(props: { at: Anchor; initial: string; keep: (text: string) => void; close: () => void }) {
  const typed = useTyped(props.initial, props.keep, props.close);
  return (
    <Popover at={props.at} onClose={typed.save} onEscape={typed.cancel}>
      <div className="box comment-box">
        <TypedField typed={typed} label="Comment" />
      </div>
    </Popover>
  );
}
