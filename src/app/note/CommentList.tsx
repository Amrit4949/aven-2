/* "Comments" in Note options: every comment of the note, also those that are done and those whose words are
   gone, which are shown with the words as they were. */

import type { Editor } from '@tiptap/core';
import { useState } from 'react';
import { showHere } from '../../editor/plugins/folding';
import type { NoteComment } from '../../main/library/library';
import { useApp } from '../state/app';
import { Button, IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { commented, finish, onDay, useComments, write } from './commentRows';
import { intoSight } from './intoSight';
import { TypedField, useTyped } from './typed';

export function CommentList({ editor, noteId, readOnly }: { editor: Editor; noteId: string; readOnly: boolean }) {
  const set = useApp((s) => s.set);
  const loaded = useComments(noteId);
  const rows = loaded ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const close = () => set({ dialog: null });
  useLayer(close);
  const box = useDialog();
  const here = commented(editor.state.doc);
  // As they stand in the note; those whose words are gone come last, the oldest first.
  const place = (r: NoteComment) => here.get(r.id)?.from ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...rows].sort((a, b) => place(a) - place(b));

  const go = (id: string) => {
    close();
    const at = here.get(id);
    if (!at) return;
    requestAnimationFrame(() => {
      showHere(editor.view, at.from + 1);
      intoSight(editor.view.dom.querySelector(`[data-comment="${CSS.escape(id)}"]`));
    });
  };

  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog comments" role="dialog" aria-modal="true" aria-label="Comments">
        <header className="dialog-head">
          <h2>Comments</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        {!loaded ? null : !rows.length ? (
          <p className="browse-empty">No comments yet. Choose words and press Ctrl+Shift+M.</p>
        ) : (
          <ul className="comment-list">
            {sorted.map((row) => {
              const words = here.get(row.id)?.words ?? row.quote;
              return (
                <li key={row.id} className={row.doneAt === null ? undefined : 'is-done'}>
                  <blockquote>{words || 'No words'}</blockquote>
                  {!here.has(row.id) && <p className="comment-note">These words are no longer in the note</p>}
                  {editing === row.id ? (
                    <Editing
                      row={row}
                      keep={(text) => write({ noteId, id: row.id, quote: row.quote, text })}
                      close={() => setEditing(null)}
                    />
                  ) : (
                    <p>{row.text}</p>
                  )}
                  <div className="comment-foot">
                    <span>
                      {onDay(row.createdAt)}
                      {row.doneAt !== null && ' · Done'}
                    </span>
                    {here.has(row.id) && <Button kind="quiet" label="Go to words" onClick={() => go(row.id)} />}
                    {!readOnly && editing !== row.id && (
                      <>
                        <Button kind="quiet" label="Edit" onClick={() => setEditing(row.id)} />
                        <Button
                          kind="quiet"
                          label={row.doneAt === null ? 'Done' : 'Not done'}
                          onClick={() => finish(row.id, row.doneAt === null)}
                        />
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Editing({ row, keep, close }: { row: NoteComment; keep: (text: string) => void; close: () => void }) {
  const typed = useTyped(row.text, keep, close);
  // Above the dialog: Escape leaves the edit, not the list.
  useLayer(typed.cancel);
  return <TypedField typed={typed} label="Comment" />;
}
