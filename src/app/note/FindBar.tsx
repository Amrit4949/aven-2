/* Ctrl+F: the bar that finds words in the open note, and with Ctrl+H puts others in their place. It lies over
   the top right of the page and moves nothing. Looking changes nothing in the note. */

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import { findIn, findKey, MOST_HITS, replaceHits, type FindAsk } from '../../editor/plugins/find';
import { showHere } from '../../editor/plugins/folding';
import { keyName } from '../../shared/text/keyName';
import { useApp } from '../state/app';
import { Button, IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { intoSight } from './intoSight';

/** Words chosen inside one line of the note, to be looked for. */
function chosenWords(editor: Editor): string {
  const { selection, doc } = editor.state;
  if (selection.empty || !(selection instanceof TextSelection) || !selection.$from.sameParent(selection.$to)) return '';
  const words = doc.textBetween(selection.from, selection.to, undefined, '\uFFFC');
  return words.length <= 200 && !words.includes('\uFFFC') ? words : '';
}

/** Opened with Ctrl+F, or with `replace` by Ctrl+H. While it is open it hears these keys itself. */
export function FindBar({
  editor,
  replace,
  readOnly,
  onClose,
}: {
  editor: Editor;
  replace: boolean;
  readOnly: boolean;
  onClose: () => void;
}) {
  const [words, setWords] = useState(() => chosenWords(editor));
  const [exact, setExact] = useState(false);
  const [other, setOther] = useState('');
  const [replacing, setReplacing] = useState(replace);
  const [said, setSaid] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const found = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const s = findKey.getState(e.state);
      return s && !s.lit ? { looking: true, n: s.hits.length, at: s.at } : { looking: false, n: 0, at: -1 };
    },
  });

  /** Opens what hides the current hit, for this visit, and brings it into sight below the bar. */
  const show = () => {
    const s = findKey.getState(editor.state);
    const hit = s?.hits[s.at];
    if (!hit) return;
    showHere(editor.view, hit.from);
    intoSight(editor.view.dom.querySelector('.find-hit.is-at'), box.current?.offsetHeight ?? 0);
  };
  const look = (sought: string, capitals: boolean) => {
    const ask: FindAsk = { do: 'look', words: [sought], exact: capitals, near: editor.state.selection.from };
    editor.view.dispatch(editor.state.tr.setMeta(findKey, ask));
    show();
  };
  const go = (by: 1 | -1) => {
    const s = findKey.getState(editor.state);
    // The note was put in anew meanwhile (an older text was brought back): it is looked through again.
    if (!s || s.lit) return look(words, exact);
    if (!s.hits.length) return;
    setSaid('');
    editor.view.dispatch(editor.state.tr.setMeta(findKey, { do: 'at', at: s.at + by } satisfies FindAsk));
    show();
  };

  const take = () => {
    field.current?.focus();
    field.current?.select();
  };
  // Opened: the field takes the caret, and the words chosen in the note are looked for.
  const open = useRef(() => {
    look(words, exact);
    take();
  });
  useEffect(() => open.current(), []);
  // Pressed again while open: the same, with the words chosen now.
  const again = useRef((_replace: boolean) => {});
  useEffect(() => {
    again.current = (withReplace) => {
      const chosen = chosenWords(editor);
      if (withReplace) setReplacing(true);
      if (chosen) {
        setSaid('');
        setWords(chosen);
        look(chosen, exact);
      }
      take();
    };
  });
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.isComposing || useApp.getState().dialog) return;
      const name = keyName(e);
      if (name !== 'ctrl+f' && name !== 'ctrl+h') return;
      e.preventDefault();
      again.current(name === 'ctrl+h');
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, []);

  const close = () => {
    const s = findKey.getState(editor.state);
    const hit = s?.hits[s.at];
    const inBar = Boolean(box.current?.contains(document.activeElement));
    const tr = editor.state.tr.setMeta(findKey, { do: 'off' } satisfies FindAsk);
    // From the bar the caret goes to the hit. Someone who went back into the note keeps their place.
    if (inBar && hit) tr.setSelection(TextSelection.create(tr.doc, hit.to));
    editor.view.dispatch(tr);
    if (inBar) editor.view.focus();
    onClose();
  };
  useLayer(close);

  /** Writes the new words in one step and goes on from after them. */
  const write = (all: boolean) => {
    const s = findKey.getState(editor.state);
    const hit = s?.hits[s.at];
    if (!s || !hit) return;
    const hits = all ? findIn(editor.state.doc, [words], exact, false, Infinity) : [hit];
    const tr = replaceHits(editor.state, hits, other);
    if (!tr) {
      if (all) setSaid('They read so already');
      else go(1);
      return;
    }
    const near = all ? 0 : tr.mapping.map(hit.to);
    const changed = tr.steps.length;
    editor.view.dispatch(tr.setMeta(findKey, { do: 'look', words: [words], exact, near } satisfies FindAsk));
    setSaid(all ? `${changed.toLocaleString('en-IN')} replaced` : '');
    show();
  };

  const onKeys = (e: React.KeyboardEvent<HTMLInputElement>, enter: (back: boolean) => void) => {
    // While a sign is composed every key belongs to the input method.
    if (e.nativeEvent.isComposing || e.keyCode === 229 || e.key !== 'Enter') return;
    e.preventDefault();
    enter(e.shiftKey);
  };
  const none = found.n === 0;
  const count = none
    ? words && found.looking
      ? 'Not found'
      : ''
    : `${(found.at + 1).toLocaleString('en-IN')} of ${found.n.toLocaleString('en-IN')}${found.n >= MOST_HITS ? '+' : ''}`;

  return (
    <div className="find-place">
      <div className="find-bar" ref={box} role="search" aria-label="Find in this note">
        <IconButton
          icon={replacing ? 'down' : 'right'}
          label="Replace"
          keys="Ctrl+H"
          on={replacing}
          disabled={readOnly}
          data-tip={readOnly ? 'Restore the note to replace words in it' : 'Replace'}
          onClick={() => setReplacing(!replacing)}
        />
        <div className="find-rows">
          <div className="find-row">
            <div className="field">
              <input
                ref={field}
                value={words}
                onChange={(e) => {
                  setSaid('');
                  setWords(e.target.value);
                  look(e.target.value, exact);
                }}
                onKeyDown={(e) => onKeys(e, (back) => go(back ? -1 : 1))}
                placeholder="Find in this note"
                aria-label="Find"
                spellCheck={false}
              />
              <span className="find-count tnum" role="status">
                {said || count}
              </span>
            </div>
            <button
              type="button"
              className={`find-case${exact ? ' is-on' : ''}`}
              aria-label="Match capitals"
              aria-pressed={exact}
              data-tip="Match capitals"
              onClick={() => {
                setSaid('');
                setExact(!exact);
                look(words, !exact);
              }}
            >
              Aa
            </button>
            <IconButton
              icon="up"
              label="Previous"
              keys="Shift+Enter"
              disabled={none}
              data-tip={none ? 'Previous: nothing is found' : 'Previous'}
              onClick={() => go(-1)}
            />
            <IconButton
              icon="down"
              label="Next"
              keys="Enter"
              disabled={none}
              data-tip={none ? 'Next: nothing is found' : 'Next'}
              onClick={() => go(1)}
            />
            <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
          </div>
          {replacing && !readOnly && (
            <div className="find-row">
              <div className="field">
                <input
                  value={other}
                  onChange={(e) => setOther(e.target.value)}
                  onKeyDown={(e) => onKeys(e, () => write(false))}
                  placeholder="Replace with"
                  aria-label="Replace with"
                  spellCheck={false}
                />
              </div>
              <Button label="Replace" disabled={none} onClick={() => write(false)} />
              <Button label="All" aria-label="Replace all" disabled={none} onClick={() => write(true)} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
