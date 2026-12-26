/* Safety copies: the list, one more now, and a look inside any of them. A copy is never opened
   itself: the main process opens a copy of it, which is removed when this is closed. */

import { useEffect, useState } from 'react';
import type { Note, NoteHead } from '../../main/library/library';
import type { Copy } from '../../shared/api';
import { dayName, PLAIN } from '../../shared/trouble';
import { Reading } from '../note/Reading';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Button, IconButton } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';

const size = (bytes: number) =>
  bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
const many = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'note' : 'notes'}`;
const failed = (e: unknown) => `That could not be done: ${PLAIN[asTrouble(e).why]}.`;

export function Copies() {
  const set = useApp((s) => s.set);
  const [copies, setCopies] = useState<Copy[] | null>(null);
  const [inside, setInside] = useState<Copy | null>(null);
  const [cameFrom, setCameFrom] = useState('');
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useDialog();
  const close = () => set({ dialog: null });
  useLayer(close);
  useEffect(() => {
    void ask('library.copies').then(setCopies, (e: unknown) => setWrong(failed(e)));
    // Whatever was opened to be looked into is removed again.
    return () => void ask('copy.close');
  }, []);

  const copyNow = () => {
    setBusy(true);
    setWrong('');
    void ask('library.copyNow')
      .then(() => ask('library.copies'))
      .then(setCopies, (e: unknown) => setWrong(failed(e)))
      .finally(() => setBusy(false));
  };

  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog browse" role="dialog" aria-modal="true" aria-label="Safety copies">
        <header className="dialog-head">
          <div className="dialog-title">
            {inside && (
              <IconButton
                icon="back"
                label="Back to the list of copies"
                onClick={() => {
                  setCameFrom(inside.name);
                  setInside(null);
                }}
              />
            )}
            <h2>{inside ? `Copy of ${dayName(inside.day)}` : 'Safety copies'}</h2>
          </div>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        {wrong && (
          <p className="browse-wrong" role="alert">
            {wrong}
          </p>
        )}
        {inside ? (
          <LookInside copy={inside} onWrong={setWrong} />
        ) : (
          <>
            <div className="copies">
              {copies?.map((c) => (
                <div className="set-row" key={c.name}>
                  <div>
                    <b>Copy of {dayName(c.day)}</b>
                    <p>
                      {c.notes === null ? 'This copy cannot be opened' : `${many(c.notes)}, ${size(c.bytes)}`}
                      {c.name.startsWith('before-update') && ', made before an update'}
                      {c.name.startsWith('before-bringing-in') && ', made before old notes were brought in'}
                      {c.name.startsWith('before-bringing-back') && ', made before notes were brought back'}
                      {c.name.startsWith('before-pen-marks') && ', made before old pen marks were placed'}
                      {c.name.startsWith('kept') && ', kept because it has more notes than a later one'}
                    </p>
                  </div>
                  <Button
                    label="Look inside"
                    disabled={c.notes === null}
                    autoFocus={c.name === cameFrom}
                    onClick={() => setInside(c)}
                  />
                </div>
              ))}
              {copies?.length === 0 && <p className="browse-empty">No safety copy has been made yet.</p>}
            </div>
            <footer className="dialog-foot">
              <Button kind="quiet" label="Open folder" onClick={() => void ask('library.openFolder')} />
              <Button kind="primary" label="Copy now" disabled={busy} onClick={copyNow} />
            </footer>
          </>
        )}
      </section>
    </div>
  );
}

function LookInside({ copy, onWrong }: { copy: Copy; onWrong: (words: string) => void }) {
  const { set, openNote, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState<NoteHead[] | null>(null);
  const [id, setId] = useState('');
  const [note, setNote] = useState<Note | null>(null);
  const [bringing, setBringing] = useState(false);
  useEffect(() => {
    let left = false;
    void ask('copy.list', copy.name, query).then(
      (found) => {
        if (!left) setNotes(found);
      },
      (e: unknown) => onWrong(failed(e)),
    );
    return () => {
      left = true;
    };
  }, [copy.name, query, onWrong]);
  useEffect(() => {
    let left = false;
    if (id)
      void ask('copy.read', copy.name, id).then(
        (n) => {
          if (!left) setNote(n);
        },
        (e: unknown) => onWrong(failed(e)),
      );
    return () => {
      left = true;
    };
  }, [copy.name, id, onWrong]);

  const bring = async () => {
    setBringing(true); // a second press must not bring it twice
    const made = await ask('copy.take', copy.name, id);
    await refresh();
    openNote(made);
    set({ toast: { text: `Brought back from the copy of ${dayName(copy.day)}.` } });
  };
  const arrows = (e: React.KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!by || !notes) return;
    e.preventDefault();
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
    rows[rows.indexOf(document.activeElement as HTMLElement) + by]?.focus();
  };

  return (
    <div className="browse-columns">
      <div className="browse-list">
        <label className="field browse-search">
          <Icon name="search" size={16} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this copy"
            aria-label="Search this copy"
          />
        </label>
        <div role="listbox" aria-label="Notes in this copy" onKeyDown={arrows}>
          {notes?.map((n) => (
            <button
              type="button"
              role="option"
              aria-selected={n.id === id}
              className="browse-row"
              key={n.id}
              onClick={() => setId(n.id)}
            >
              <b>{n.title || n.firstLine || 'Untitled'}</b>
              <span>{new Date(n.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
            </button>
          ))}
        </div>
        {notes?.length === 0 && <p className="browse-empty">No note with these words.</p>}
        {notes?.length === 1000 && <p className="browse-empty">The newest 1,000 are shown. Search to find others.</p>}
      </div>
      <div className="browse-main">
        {note ? (
          <Reading doc={note.doc} title={note.title} />
        ) : (
          <p className="browse-empty browse-hint">Choose a note to read it.</p>
        )}
        <footer className="browse-foot">
          <span />
          <Button
            kind="primary"
            label="Bring this note back"
            disabled={!note || bringing}
            onClick={() => void bring()}
          />
        </footer>
      </div>
    </div>
  );
}
