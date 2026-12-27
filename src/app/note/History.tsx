/* The older texts of one note: when each was kept on the left, the chosen one on the right.
   Looking changes nothing; only "Bring this text back" writes, and keeps what was there before. */

import { useEffect, useState } from 'react';
import { readFacts } from '../../shared/doc/read';
import type { NoteDoc } from '../../shared/doc/types';
import { dayName } from '../../shared/trouble';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { flushAll } from '../state/savers';
import { Button, IconButton } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { Reading } from './Reading';

interface Version {
  at: number;
  title: string;
  why: string;
}
const WHY: Record<string, string> = {
  'before a big cut': 'Before a big cut',
  'before a recording was taken out': 'Before a recording was taken out',
  'before going back': 'Before going back',
  'changed in two places': 'Before a change made in two places',
  'before mending': 'Before the library was mended',
  'from the Drive copy': 'From the Drive copy',
  'before the one from the Drive copy': 'Before a later text came from the Drive copy',
  'before the old pen marks': 'Before the old pen marks were placed',
  'before an AI change was taken back': 'Before an AI change was taken back',
};
/** "before Claude changed it": the name the app gave, shown as text. */
const whyOf = (why: string): string | undefined => {
  const app = /^before (.+) changed it$/.exec(why)?.[1];
  return WHY[why] ?? (app ? `Before ${app} changed it` : undefined);
};
const day = (at: number) => new Date(at).toLocaleDateString('en-CA');
const time = (at: number) => new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
function dayLabel(of: string): string {
  if (of === day(Date.now())) return 'Today';
  return of === day(Date.now() - 86_400_000) ? 'Yesterday' : dayName(of);
}
export function wordsLine(words: number, now: number): string {
  const n = (x: number) => x.toLocaleString('en-IN');
  const by = words - now;
  const compared = by === 0 ? 'as many as now' : `${n(Math.abs(by))} ${by < 0 ? 'fewer' : 'more'} than now`;
  return `${n(words)} ${words === 1 ? 'word' : 'words'}, ${compared}`;
}

export function History({ noteId }: { noteId: string }) {
  const set = useApp((s) => s.set);
  const [loaded, setLoaded] = useState<{ versions: Version[]; words: number } | null>(null);
  const close = () => set({ dialog: null });
  useLayer(close);
  useEffect(() => {
    let left = false;
    // The last words are saved first, so that "now" is what is on the screen.
    void flushAll()
      .then(() =>
        Promise.all([
          library.versions(noteId),
          // A new note with nothing typed in it is not in the library yet.
          library.readNote(noteId).then(
            (note) => readFacts(note.doc).words,
            () => 0,
          ),
        ]),
      )
      .then(([versions, words]) => {
        if (!left) setLoaded({ versions, words });
      });
    return () => {
      left = true;
    };
  }, [noteId]);
  if (!loaded) return null;
  return <Versions noteId={noteId} {...loaded} close={close} />;
}

function Versions({
  noteId,
  versions,
  words,
  close,
}: {
  noteId: string;
  versions: Version[];
  words: number;
  close: () => void;
}) {
  const { set, reopen, refresh } = useApp();
  const [at, setAt] = useState(versions[0]?.at ?? 0);
  const [doc, setDoc] = useState<NoteDoc | null>(null);
  const box = useDialog();
  const [busy, setBusy] = useState(false); // a second press must not go back twice
  const chosen = versions.find((v) => v.at === at);
  useEffect(() => {
    let left = false;
    if (at)
      void library.readVersion(noteId, at).then((d) => {
        if (!left) setDoc(d);
      });
    return () => {
      left = true;
    };
  }, [noteId, at]);

  const arrows = (e: React.KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const next = by ? versions[versions.findIndex((v) => v.at === at) + by] : undefined;
    if (!next) return;
    e.preventDefault();
    setAt(next.at);
    e.currentTarget.querySelector<HTMLElement>(`[data-at="${next.at}"]`)?.focus();
  };
  const back = async () => {
    setBusy(true);
    // Words that are still only in the window would end up beside the old text, not before it.
    if (!(await flushAll())) {
      const text = 'Nothing was brought back: your last words are not saved yet. Try again once they are.';
      set({ dialog: null, toast: { text } });
      return;
    }
    await library.restoreVersion(noteId, at);
    reopen();
    await refresh();
    set({ dialog: null, toast: { text: 'Brought back. What was here before is in History.' } });
  };

  return (
    <div
      className="scrim"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section ref={box} className="dialog browse" role="dialog" aria-modal="true" aria-label="History">
        <header className="dialog-head">
          <h2>History</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        {!versions.length ? (
          <p className="browse-empty">No older texts yet. Aven keeps one now and then while you write.</p>
        ) : (
          <div className="browse-columns">
            <div className="browse-list" role="listbox" aria-label="Older texts" onKeyDown={arrows}>
              {versions.map((v, i) => (
                <div key={v.at} role="presentation">
                  {(i === 0 || day(versions[i - 1]!.at) !== day(v.at)) && (
                    <div className="browse-day">{dayLabel(day(v.at))}</div>
                  )}
                  <button
                    type="button"
                    role="option"
                    aria-selected={v.at === at}
                    className="browse-row"
                    data-at={v.at}
                    data-first={v.at === at ? '' : undefined}
                    tabIndex={v.at === at ? 0 : -1}
                    onClick={() => setAt(v.at)}
                  >
                    <b>{time(v.at)}</b>
                    {whyOf(v.why) && <span>{whyOf(v.why)}</span>}
                  </button>
                </div>
              ))}
            </div>
            <div className="browse-main">
              {doc && <Reading doc={doc} title={chosen?.title ?? ''} />}
              <footer className="browse-foot">
                <span role="status">{doc ? wordsLine(readFacts(doc).words, words) : ''}</span>
                <Button
                  kind="primary"
                  label="Bring this text back"
                  disabled={!doc || busy}
                  onClick={() => void back().finally(() => setBusy(false))}
                />
              </footer>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
