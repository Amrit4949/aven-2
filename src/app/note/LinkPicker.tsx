/* The list that "[[" opens: eight notes by what is typed, then a new note of that name. Enter puts the link in.
   A whole title followed by "]]" becomes a link by itself. */

import { posToDOMRect, type Editor } from '@tiptap/core';
import { exitSuggestion } from '@tiptap/suggestion';
import { useEffect, useRef, useState } from 'react';
import { pickerKey, showPicker, type Typing } from '../../editor/plugins/linkPicker';
import { namesKey, type NowNamed } from '../../editor/plugins/noteLinks';
import type { LinkChoice, Note } from '../../main/library/library';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { Icon } from '../ui/Icon';
import { Popover } from '../ui/layers';

const same = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase().trim();

/** Puts a link where "[[…" stands, if that still stands there. */
function put(editor: Editor, typing: Typing, to: { id: string; name: string }): boolean {
  const { state } = editor;
  const { from } = typing;
  const written = `[[${typing.query}`;
  const end = from + written.length;
  if (end > state.doc.content.size || state.doc.textBetween(from, end) !== written) return false;
  const chip = state.schema.nodes.noteLink!.create(
    { id: to.id, title: to.name },
    null,
    state.doc.resolve(from).marks(),
  );
  // Named as a step of its own: one undo brings back what was typed.
  const names: [string, NowNamed][] = [[to.id, { name: to.name, trashed: false }]];
  editor.view.dispatch(state.tr.replaceWith(from, end, chip).setMeta(namesKey, names).setMeta('uiEvent', 'link'));
  return true;
}

export function LinkPicker({ editor, note, write }: { editor: Editor; note: Note; write: () => Promise<void> }) {
  const [typing, setTyping] = useState<Typing | null>(null);
  const [found, setFound] = useState<{ query: string; notes: LinkChoice[] }>({ query: '', notes: [] });
  const [cursor, setCursor] = useState({ query: '', at: 0 });
  const notebooks = useApp((s) => s.notebooks);
  const query = typing?.query ?? '';
  const name = query.trim();
  const closing = query.endsWith(']]');
  const close = () => exitSuggestion(editor.view, pickerKey);

  useEffect(() => {
    if (!typing || closing) return undefined;
    let old = false;
    void library.linkChoices(typing.query, note.id).then((notes) => {
      if (!old) setFound({ query: typing.query, notes });
    });
    return () => {
      old = true;
    };
  }, [typing, closing, note.id]);

  // "[[A whole title]]" typed out: if there is a note of that name, it is a link.
  useEffect(() => {
    if (!typing || !closing) return undefined;
    let old = false;
    const title = typing.query.slice(0, -2).trim();
    void library.linkChoices(title, note.id).then((notes) => {
      if (old) return;
      const hit = notes.find((n) => same(n.name, title));
      if (hit) put(editor, typing, hit);
      else exitSuggestion(editor.view, pickerKey);
    });
    return () => {
      old = true;
    };
  }, [editor, typing, closing, note.id]);

  /** A note that is linked before it is written: it is made in the notebook of this one, empty. */
  const make = async () => {
    const at = typing;
    if (!at) return;
    await write();
    const made = await library.createNote({ notebookId: note.notebookId, title: name });
    void useApp.getState().refresh();
    // Gone to another note meanwhile: this list belongs to the one that was left, and no link goes into the next.
    if (useApp.getState().spot.noteId !== note.id || !put(editor, at, { id: made.id, name }))
      useApp.getState().set({ toast: { text: `“${name}” was made, but the link was not put in` } });
  };

  // Only what was found for the words as they stand, so that Enter never takes a row of an earlier moment.
  const notes = found.query === query ? found.notes : [];
  const rows = [
    ...notes.map((n) => ({
      key: n.id,
      icon: 'notes' as const,
      label: n.name,
      side: notebooks.find((b) => b.id === n.notebookId)?.name,
      pick: () => void (typing && put(editor, typing, n)),
    })),
    ...(name && found.query === query
      ? [{ key: 'new', icon: 'plus' as const, label: `New note “${name}”`, side: undefined, pick: () => void make() }]
      : []),
  ];
  const at = cursor.query === query ? Math.min(cursor.at, rows.length - 1) : 0;

  const key = useRef<(e: KeyboardEvent) => boolean>(() => false);
  useEffect(() => {
    key.current = (e) => {
      if (!rows.length || e.ctrlKey || e.altKey || e.metaKey) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setCursor({ query, at: (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length });
        return true;
      }
      if (e.key !== 'Enter' && e.key !== 'Tab') return false;
      rows[at]?.pick();
      return true;
    };
  });
  useEffect(() => showPicker(editor, { show: setTyping, key: (e) => key.current(e) }), [editor]);

  if (!typing || closing || !rows.length) return null;
  const anchor = {
    getBoundingClientRect: () => posToDOMRect(editor.view, typing.from, typing.from),
    contextElement: editor.view.dom,
  };
  return (
    <Popover at={anchor} onClose={close}>
      <div className="menu link-menu" role="listbox" aria-label="Notes to link">
        {rows.map((r, i) => (
          <button
            type="button"
            role="option"
            aria-selected={i === at}
            className={`menu-row${i === at ? ' is-on' : ''}`}
            key={r.key}
            ref={(el) => {
              if (i === at) el?.scrollIntoView({ block: 'nearest' });
            }}
            onPointerMove={() => setCursor({ query, at: i })}
            onClick={r.pick}
          >
            <Icon name={r.icon} size={16} />
            <span className="menu-label">{r.label}</span>
            {r.side && <span className="menu-side">{r.side}</span>}
          </button>
        ))}
      </div>
    </Popover>
  );
}
