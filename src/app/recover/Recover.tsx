/* Shown in place of Aven when the library cannot be opened. Whatever is pressed here, nothing is
   removed: a damaged file is renamed and kept, and a safety copy is copied, never moved. */

import { useState, type ReactNode } from 'react';
import type { Copy, LibraryState, Recovered } from '../../shared/api';
import { dayName, mendedLines, PLAIN } from '../../shared/trouble';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Button } from '../ui/controls';
import { Mark } from '../ui/Icon';

type Broken = Extract<LibraryState, { ok: false }>;
const notes = (c: Copy) => `${(c.notes ?? 0).toLocaleString('en-IN')} ${c.notes === 1 ? 'note' : 'notes'}`;

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="window recover">
      <header className="title-bar">
        <span className="title-mark">
          <Mark size={18} />
        </span>
      </header>
      <div className="recover-scroll">
        <main className="recover-card">
          <h1>{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}

function CopyRow({ copy, busy, use, first }: { copy: Copy; busy: boolean; use: () => void; first?: boolean }) {
  return (
    <div className="set-row">
      <div>
        <b>Copy of {dayName(copy.day)}</b>
        <p>{notes(copy)}</p>
      </div>
      <Button
        kind={first ? 'primary' : 'secondary'}
        label="Use this copy"
        disabled={busy}
        autoFocus={first}
        onClick={use}
      />
    </div>
  );
}

export function Recover({ first }: { first: Broken }) {
  const [state, setState] = useState(first);
  const [report, setReport] = useState<Recovered | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');

  /** Looks again how the library stands; opens Aven if it can be opened. */
  const again = async () => {
    const now = await ask('library.state');
    if (now.ok) location.reload();
    else setState(now);
  };
  const run = (work: () => Promise<unknown>) => {
    setBusy(true);
    setWrong('');
    void work()
      .catch(async (e: unknown) => {
        const { why, message } = asTrouble(e);
        setWrong(why === 'other' ? message.replace(/^.*?Error: (\[\w+\] )?/, '') : `It did not work: ${PLAIN[why]}.`);
        await again().catch(() => undefined); // the message above already says what went wrong
      })
      .finally(() => setBusy(false));
  };
  const use = (name: string) => run(async () => setReport(await ask('library.recover', name)));
  const folder = <Button kind="quiet" label="Open folder" onClick={() => run(() => ask('library.openFolder'))} />;

  if (report)
    return (
      <Page title="Your notes are here">
        {mendedLines(report).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="recover-foot">
          {folder}
          <Button kind="primary" label="Open Aven" autoFocus onClick={() => location.reload()} />
        </div>
      </Page>
    );

  const [newest, ...older] = state.copies;
  return (
    <Page
      title={
        state.why === 'damaged'
          ? 'Your library file is damaged'
          : state.why === 'newer'
            ? 'This library is from a newer Aven'
            : 'Aven cannot open its library just now'
      }
    >
      {state.why === 'damaged' && (
        <>
          <p>
            Nothing has been deleted. Aven can start again from a safety copy, then fetch from the damaged file whatever
            is newer. The damaged file is kept.
          </p>
          {newest ? (
            <>
              <CopyRow copy={newest} busy={busy} use={() => use(newest.name)} first />
              {all && older.map((c) => <CopyRow key={c.name} copy={c} busy={busy} use={() => use(c.name)} />)}
              {!all && older.length > 0 && <Button kind="quiet" label="Another copy" onClick={() => setAll(true)} />}
            </>
          ) : (
            <>
              <p>There is no safety copy that can be opened.</p>
              <Button kind="primary" label="Fetch what can still be read" disabled={busy} onClick={() => use('')} />
            </>
          )}
        </>
      )}
      {state.why === 'newer' && <p>Update Aven to open it. Nothing in it was changed.</p>}
      {state.why !== 'damaged' && state.why !== 'newer' && (
        <p>The reason: {PLAIN[state.why]}. Nothing in the library was changed.</p>
      )}
      {wrong && (
        <p className="recover-wrong" role="alert">
          {wrong}
        </p>
      )}
      {busy && <p role="status">Working. This can take a minute…</p>}
      <div className="recover-foot">
        {folder}
        {state.why !== 'damaged' && state.why !== 'newer' && (
          <Button kind="primary" label="Try again" disabled={busy} autoFocus onClick={() => run(again)} />
        )}
      </div>
    </Page>
  );
}
