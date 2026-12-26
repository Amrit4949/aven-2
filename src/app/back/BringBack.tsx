/* Bringing notes back from the Drive copy: whether there is one, what is in it, how far it is, and the report. */

import { useEffect, useState, type ReactNode } from 'react';
import type { BackLook, HistoryThere } from '../../shared/back';
import { Count, Frame } from '../old/BringIn';
import { SettingRow } from '../settings/SettingRow';
import { useApp } from '../state/app';
import { Button, Switch } from '../ui/controls';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { BackReport } from './BackReport';
import { lastBack, openBack, useBack, type Phase } from './run';

const LATER = 'You can bring notes back later: Settings, Drive copy.';
const WHY: Record<Extract<Phase, { at: 'no' }>['why'], string> = {
  none: 'There is no copy of Aven in this folder. Choose the folder "Aven Library", or the one it lies in. If Google Drive was installed just now, wait until it shows that folder.',
  old: 'This is the folder of the old Aven. Its notes come in under Settings, Import and export.',
  later: 'A later Aven wrote this copy. Update Aven on this computer first. Nothing was changed.',
  unread:
    'The copy is there, but it cannot be read now. Perhaps it is only in the cloud, and this computer is offline or Google Drive is not running. Nothing was changed.',
  empty: 'There is not one note in this copy.',
  cancelled: '',
};
const HISTORY: Record<HistoryThere, string> = {
  offered: '',
  used: 'The older texts under History come only into a new, empty Aven.',
  none: 'The folder holds no copy of the whole library yet, so the older texts under History cannot come.',
  damaged: 'The copy of the whole library there is damaged, so the older texts under History cannot come. The notes can.', // prettier-ignore
  later: 'A later Aven made the copy of the whole library there, so the older texts under History cannot come. The notes can.', // prettier-ignore
  unread: 'The copy of the whole library cannot be read now. The notes can come, and the older texts under History another time.', // prettier-ignore
};

function when(look: Extract<BackLook, { ok: true }>): string {
  const at = look.writtenAt === null ? NaN : Date.parse(look.writtenAt);
  const day = Number.isNaN(at)
    ? ''
    : ` on ${new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}`; // prettier-ignore
  return look.computer || day ? `Written last${look.computer ? ` by the computer ${look.computer}` : ''}${day}. ` : '';
}

export function BringBack() {
  const set = useApp((s) => s.set);
  const { settings, setSetting } = useApp();
  const { phase, from, look, bring, stop, leave } = useBack();
  const [history, setHistory] = useState(true);
  const box = useDialog();
  useEffect(() => leave, [leave]);
  const close = () => {
    if (phase.at === 'offer') {
      setSetting('backAsked', true);
      set({ toast: { text: LATER } });
    }
    set({ dialog: null });
  };
  useLayer(close);
  // Each step has its own buttons: the focus goes to the one that goes on.
  const { at } = phase;
  useEffect(() => {
    const next = (kind: string) => box.current?.querySelector<HTMLElement>(`.dialog-foot ${kind}`);
    (next('.btn-primary') ?? next('.btn'))?.focus();
  }, [at, box]);

  const report = lastBack(settings);
  if (at === 'report' && report)
    return <BackReport report={report} box={box} close={close} again={() => openBack(from)} />;

  let title = 'Bring back from a copy';
  let body: ReactNode = null;
  let foot: ReactNode = <Button label="Close" onClick={close} />;
  const other = <Button label="Choose the folder" onClick={() => void look('ask')} />;
  switch (phase.at) {
    case 'offer':
      title = 'Do you have a copy in Drive?';
      body = phase.found ? (
        <p>
          Aven found a copy of a library in Google Drive on this computer. Its notes, pictures, notebooks and tasks can
          come back from there. The folder is only read.
        </p>
      ) : (
        <p>
          If you kept a copy of your notes in Google Drive, all of it can come back. Install Google Drive for desktop
          first, and wait until it shows the folder &quot;Aven Library&quot;. A copy on a stick works too.
        </p>
      );
      foot = (
        <>
          <Button kind="quiet" label="No, start new" onClick={close} />
          {phase.found && other}
          {phase.found ? (
            <Button kind="primary" label="Look into it" onClick={() => void look('found')} />
          ) : (
            <Button kind="primary" label="Choose the folder" onClick={() => void look('ask')} />
          )}
        </>
      );
      break;
    case 'looking':
      body = (
        <p role="status">Aven is looking into the copy. If it is only in the cloud, this can take some minutes.</p>
      );
      break;
    case 'no':
      body = <p role="alert">{WHY[phase.why]}</p>;
      foot = (
        <>
          <Button kind="quiet" label="Not now" onClick={close} />
          {phase.why === 'unread' ? (
            <>
              {other}
              <Button kind="primary" label="Try again" onClick={() => openBack(from)} />
            </>
          ) : (
            <Button kind="primary" label="Choose the folder" onClick={() => void look('ask')} />
          )}
        </>
      );
      break;
    case 'wrong':
      body = <p role="alert">{phase.text}</p>;
      foot = (
        <>
          <Button kind="quiet" label="Close" onClick={close} />
          <Button kind="primary" label="Start again" onClick={() => openBack(from)} />
        </>
      );
      break;
    case 'found': {
      const seen = phase.look;
      body = (
        <>
          <p>{when(seen)}The folder is only read.</p>
          <div className="bring-counts">
            <Count icon="notes" n={seen.notes} what={seen.notes === 1 ? 'note' : 'notes'} />
            <Count icon="notebook" n={seen.notebooks} what={seen.notebooks === 1 ? 'notebook' : 'notebooks'} />
            <Count icon="picture" n={seen.files} what="pictures and files" />
          </div>
          <p>
            {seen.fresh
              ? 'This Aven is new and empty, so everything comes back as it was.'
              : 'What is missing here is added. Where a note differs, the text changed last stays, and the other goes into its History. Nothing here is removed.'}
          </p>
          {seen.history === 'offered' ? (
            <SettingRow
              name="Older texts too"
              note={`What stands under History, from the copy of the whole library${seen.day ? ` of ${dayWords(seen.day)}` : ''}. It was checked.`}
            >
              <Switch on={history} label="Older texts too" onToggle={setHistory} />
            </SettingRow>
          ) : (
            <p>{HISTORY[seen.history]}</p>
          )}
        </>
      );
      foot = (
        <>
          <Button kind="quiet" label="Not now" onClick={close} />
          <Button label="Another folder" onClick={() => void look('ask')} />
          <Button kind="primary" label="Bring back" onClick={() => void bring(history)} />
        </>
      );
      break;
    }
    case 'going': {
      const { done, total, stopping } = phase;
      const share = total ? Math.floor((100 * done) / total) : 0;
      title = 'Bringing your notes back';
      body = (
        <>
          <p>A safety copy of your library is made first. You can close this and go on writing.</p>
          <div
            className="bring-bar"
            role="progressbar"
            aria-label={title}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={share}
          >
            <i style={{ width: `${share}%` }} />
          </div>
          <p className="tnum">
            {total
              ? `${done.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} notes, pictures and older texts`
              : 'Getting ready'}
          </p>
        </>
      );
      foot = <Button label={stopping ? 'Stopping' : 'Stop'} disabled={stopping} onClick={stop} />;
      break;
    }
  }
  return (
    <Frame title={title} box={box} close={close} foot={foot}>
      <div className="dialog-body">{body}</div>
    </Frame>
  );
}

const dayWords = (day: string) =>
  new Date(`${day}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
