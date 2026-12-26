/* The list that "[[" opens: eight notes by what is typed, then a new note of that name. Enter puts the link in.
   A whole title followed by "]]" becomes a link by itself.

   The list is drawn a moment after the typing it answers. So a choice goes in only where the brackets still
   hold the words it was made for, and Enter pressed before the list has caught up waits for it. */

import { posToDOMRect, type Editor } from '@tiptap/core';
import { exitSuggestion } from '@tiptap/suggestion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pickerKey, showPicker, type Typing } from '../../editor/plugins/linkPicker';
import { namesKey, type NowNamed } from '../../editor/plugins/noteLinks';
import type { LinkChoice, Note } from '../../main/library/library';
import { withoutJoiners } from '../../shared/text/joiners';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { writingPage } from '../state/writing';
import { Icon } from '../ui/Icon';
import { Popover } from '../ui/layers';

const same = (a: string, b: string) => withoutJoiners(a).toLowerCase() === withoutJoiners(b).toLowerCase().trim();

type To = { id: string; name: string };

/** Puts a link in place of the stretch from `from` to `end`. */
function chipAt(editor: Editor, from: number, end: number, to: To): void {
  const { state } = editor;
  const chip = state.schema.nodes.noteLink!.create(
    { id: to.id, title: to.name },
    null,
    state.doc.resolve(from).marks(),
  );
  // Named as a step of its own: one undo brings back what was typed.
  const names: [string, NowNamed][] = [[to.id, { name: to.name, trashed: false }]];
  editor.view.dispatch(state.tr.replaceWith(from, end, chip).setMeta(namesKey, names).setMeta('uiEvent', 'link'));
}

/** A choice from the list: it goes in only if the brackets hold exactly the words it was chosen for. */
function put(editor: Editor, asked: Typing, to: To): boolean {
  const now = pickerKey.getState(editor.state);
  if (!now?.active || now.range.from !== asked.from || now.query !== asked.query) return false;
  chipAt(editor, now.range.from, now.range.to, to);
  return true;
}

/** "[[A whole title]]" typed out: if there is a note of that name, it becomes a link, also when more has been
    typed after it meanwhile. */
async function closed(editor: Editor, { from, query }: Typing, open: string): Promise<void> {
  const title = query.slice(0, -2).trim();
  const hit = (await library.linkChoices(title, open)).find((n) => same(n.name, title));
  const written = `[[${query}`;
  const end = from + written.length;
  const stands =
    useApp.getState().spot.noteId === open &&
    end <= editor.state.doc.content.size &&
    editor.state.doc.textBetween(from, end) === written;
  if (hit && stands) chipAt(editor, from, end, hit);
  // What names no note stays as it was typed.
  else if (!hit && pickerKey.getState(editor.state)?.query === query) exitSuggestion(editor.view, pickerKey);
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

  /** A note that is linked before it is written: it is made in the notebook of this one, empty. */
  const make = async (at: Typing) => {
    const title = at.query.trim();
    await write();
    const made = await library.createNote({ notebookId: note.notebookId, title, page: writingPage() });
    void useApp.getState().refresh();
    // Gone to another note meanwhile: this list belongs to the one that was left, and no link goes into the next.
    if (useApp.getState().spot.noteId !== note.id || !put(editor, at, { id: made.id, name: title }))
      useApp.getState().set({ toast: { text: `“${title}” was made, but the link was not put in` } });
  };
  /** Enter before the list has caught up: the first row it will have for these words. */
  const first = async (at: Typing) => {
    const [best] = await library.linkChoices(at.query, note.id);
    if (useApp.getState().spot.noteId !== note.id) return;
    if (best) put(editor, at, best);
    else if (at.query.trim()) await make(at);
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
      ? [
          {
            key: 'new',
            icon: 'plus' as const,
            label: `New note “${name}”`,
            side: undefined,
            pick: () => void (typing && make(typing)),
          },
        ]
      : []),
  ];
  const at = cursor.query === query ? Math.min(cursor.at, rows.length - 1) : 0;

  const key = useRef<(e: KeyboardEvent) => boolean>(() => false);
  // Before anything else can happen, so that Enter picks from the rows that are on the screen.
  useLayoutEffect(() => {
    key.current = (e) => {
      const now = pickerKey.getState(editor.state);
      const words = now?.query;
      if (!now?.active || typeof words !== 'string' || words.endsWith(']]')) return false;
      if (e.ctrlKey || e.altKey || e.metaKey) return false;
      const caught = words === query && found.query === words;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!caught || !rows.length) return false;
        setCursor({ query, at: (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length });
        return true;
      }
      if ((e.key !== 'Enter' && e.key !== 'Tab') || e.shiftKey) return false;
      if (!caught) void first({ from: now.range.from, to: now.range.to, query: words });
      else if (rows[at]) rows[at].pick();
      else return false;
      return true;
    };
  });
  useEffect(
    () =>
      showPicker(editor, {
        show: (next) => {
          setTyping(next);
          if (next?.query.endsWith(']]')) void closed(editor, next, note.id);
        },
        key: (e) => key.current(e),
      }),
    [editor, note.id],
  );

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
