/* Settings, Drive copy: switching it on and choosing its folder, how it stands, and what it does not hold. */

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { copyWords, type ChooseHow, type Chosen, type CopyState } from '../../shared/drive';
import { PLAIN } from '../../shared/trouble';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Button, Switch } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { useApp } from '../state/app';
import { lastBack, openBack, useBack } from '../back/run';
import { useRun } from '../old/run';
import { cameIn } from '../../shared/back';
import { SettingRow } from './SettingRow';

const NAME = 'Keep a copy in Drive';
const UPLOAD = 'Google Drive sends it on. Aven cannot see how far that is: the sign of Google Drive beside the clock shows it.'; // prettier-ignore
const STAYS = 'This folder is not in Google Drive. The copy stays on this computer, or on the stick it lies on.';

/** What the person is asked before the copy is switched on. */
type Asking = { how: 'found'; folder: string } | Exclude<Chosen, { how: 'on' | 'cancelled' }>;

/** How the copy stands, asked again while it is looked at. */
export function useCopyState(every = 1000): [CopyState | null, () => void] {
  const [state, setState] = useState<CopyState | null>(null);
  const look = useCallback(() => {
    void ask('drive.state').then(setState, () => undefined);
  }, []);
  useEffect(() => {
    look();
    const again = setInterval(look, every);
    return () => clearInterval(again);
  }, [look, every]);
  return [state, look];
}

function words(a: Asking): string {
  switch (a.how) {
    case 'found':
      return `Google Drive is on this computer: ${a.folder}. Aven makes a folder "Aven Library" in it, and writes nowhere else.`;
    case 'old':
      return `The old Aven writes to this folder, so it has to stay as it is. Aven makes nothing in it.${a.above ? ' The copy can lie beside it.' : ''}`;
    case 'inside':
      return `This is "Aven Library" itself, or a folder in it.${a.above ? ' Choose the folder it lies in.' : ''}`;
    case 'own':
      return "This is Aven's own folder. A copy in it would be lost together with it.";
    case 'data':
      return 'The old Aven keeps its library here, so this folder has to stay as it is.';
    case 'other':
      return `This folder holds the library of another computer${a.computer ? ` (${a.computer})` : ''}. Nothing in it was changed.`;
    case 'moved':
      return `This is the copy of your library, and the computer ${a.computer} wrote it last. Go on here only if Aven is not used there any more: two computers that write into one folder get in each other's way.`;
    case 'long':
      return 'This folder lies too deep inside other folders: the names of your notes would not fit. Nothing was made.';
    case 'wrong':
      return `Aven could not make its folder there: ${PLAIN[a.why]}. In Google Drive, choose "My Drive" or a folder in it.`;
  }
}

export function DriveGroup() {
  const [state, look] = useCopyState();
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const { settings, set } = useApp();
  const back = useBack((s) => s.phase);
  const old = useRun((s) => s.phase);
  const report = useBack((s) => s.report);
  const going = back.at === 'going' || old.at === 'going';
  const last = lastBack(settings);

  const doing = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setWrong('');
    try {
      await work();
    } catch (e) {
      setWrong(`That could not be done: ${PLAIN[asTrouble(e).why]}.`);
    } finally {
      setBusy(false);
      look();
    }
  };
  const answer = (chosen: Chosen) => setAsking(chosen.how === 'on' || chosen.how === 'cancelled' ? null : chosen);
  const choose = (how: ChooseHow) => void doing(async () => answer(await ask('drive.choose', how)));
  /** The first time: Google Drive if it is here, else the dialog of the system. */
  const begin = () =>
    void doing(async () => {
      const folder = await ask('drive.find');
      if (folder) setAsking({ how: 'found', folder });
      else answer(await ask('drive.choose', 'ask'));
    });
  const toggle = (on: boolean) => {
    setAsking(null);
    if (on && !state?.folder) begin();
    else void doing(async () => answer(await ask('drive.turn', on)));
  };

  if (!state) return <h3>Copy to Google Drive</h3>;
  const on = state.doing !== 'off';
  const { what, todo } = copyWords(state);
  const good = state.doing === 'copied' && !state.toGo;
  return (
    <>
      <h3>Copy to Google Drive</h3>
      <SettingRow
        name={NAME}
        note="Each note as a file that any program can read, with its pictures. Aven only writes there: a change made in the folder never changes a note here."
      >
        <Switch on={on} label={NAME} onToggle={(next) => !busy && toggle(next)} />
      </SettingRow>
      {asking && (
        <Ask words={words(asking)}>
          {asking.how === 'found' && (
            <Button kind="primary" label="Make it there" disabled={busy} onClick={() => choose('found')} />
          )}
          {asking.how === 'other' && (
            <Button kind="primary" label="Bring it in" disabled={busy || going} onClick={() => openBack('chosen')} />
          )}
          {'above' in asking && asking.above && (
            <Button kind="primary" label="Use the folder above it" disabled={busy} onClick={() => choose('above')} />
          )}
          {asking.how === 'moved' && (
            <Button kind="primary" label="Go on here" disabled={busy} onClick={() => choose('sure')} />
          )}
          <Button label="Choose another place" disabled={busy} onClick={() => choose('ask')} />
          <Button kind="quiet" label="Not now" onClick={() => setAsking(null)} />
        </Ask>
      )}
      {wrong && (
        <p className="set-note" role="alert">
          {wrong}
        </p>
      )}
      {on && (
        <div role="status">
          <SettingRow name={what} note={[todo, good && state.inDrive && UPLOAD].filter(Boolean).join(' ')}>
            <span className={good ? 'set-ok' : 'set-wait'}>
              <Icon name={good ? 'cloudOk' : todo ? 'cloudWait' : 'clock'} size={16} />
              {good ? 'Copied' : todo ? 'Waiting' : 'Writing'}
            </span>
          </SettingRow>
        </div>
      )}
      {state.folder && (
        <SettingRow name="Folder" note={state.folder + (on && !state.inDrive ? `. ${STAYS}` : '')}>
          <Button label="Open folder" disabled={busy} onClick={() => void doing(() => ask('drive.open'))} />
          <Button label="Change" disabled={busy} onClick={() => choose('ask')} />
        </SettingRow>
      )}
      {state.theirs.length > 0 && (
        <SettingRow
          name={`${count(state.theirs.length, 'file there was', 'files there were')} changed by someone else`}
          note={`Aven has written its own again. The others lie in the folder _aven, trash: ${state.theirs.slice(0, 3).map(nameOf).join(', ')}${state.theirs.length > 3 ? ' and more' : ''}.`}
        >
          <Button label="Got it" disabled={busy} onClick={() => void doing(() => ask('drive.seen'))} />
        </SettingRow>
      )}
      {state.missing > 0 && (
        <SettingRow
          name={`${count(state.missing, 'picture or file is', 'pictures or files are')} not in the copy`}
          note="Not there or damaged in the library on this computer. A good one in the copy is left as it is."
        >
          {null}
        </SettingRow>
      )}
      {on && (
        <SettingRow
          name="Write everything again"
          note="Compares each file there with your library and writes only those that differ."
        >
          <Button label="Compare and write" disabled={busy} onClick={() => void doing(() => ask('drive.again'))} />
        </SettingRow>
      )}
      <h3>If this computer is lost</h3>
      {back.at === 'going' ? (
        <SettingRow name="Bringing your notes back" note={`${num(back.done)} of ${num(back.total)}`}>
          <Button label="Show" onClick={() => set({ dialog: 'back' })} />
        </SettingRow>
      ) : (
        <SettingRow
          name="Bring back from a copy"
          note={
            going
              ? 'Old notes are being brought in. This can follow when they are here.'
              : 'Adds what is missing here. The later text of a note stays, the other goes into its History. Nothing is removed.'
          }
        >
          <Button label="Bring back" disabled={going} onClick={() => openBack(state.folder ? 'own' : 'found')} />
        </SettingRow>
      )}
      {last && !going && (
        <SettingRow
          name="Last report"
          note={`${dayWords(last.at)}: ${count(cameIn(last), 'note', 'notes')} came back.`}
        >
          <Button label="See report" onClick={report} />
        </SettingRow>
      )}
      <h3>What is not in the copy</h3>
      <p className="set-note">
        The older texts of notes, under History, are copied once a week with the whole library: those made since then
        are not there yet. Keys and passwords never are, nor which folder the copy lies in.
      </p>
    </>
  );
}

const num = (n: number) => n.toLocaleString('en-IN');
const dayWords = (at: number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const nameOf = (t: { path: string }) => t.path.split('/').at(-1);

function Ask({ words: text, children }: { words: string; children: ReactNode }) {
  return (
    <div className="set-ask" role="alert">
      <p>{text}</p>
      <div>{children}</div>
    </div>
  );
}
