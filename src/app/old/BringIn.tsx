/* Bringing in the notes of the old Aven: what was found, how far it is, and the report at the end. */

import { useEffect, useState, type ReactNode } from 'react';
import type { LeaveOut, OldFrom } from '../../shared/old';
import { SettingRow } from '../settings/SettingRow';
import { useApp } from '../state/app';
import { Button, IconButton, Switch } from '../ui/controls';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { useLayer } from '../ui/layers';
import { useDialog } from '../ui/useDialog';
import { Report } from './Report';
import { lastReport, NOT_HERE, openBringIn, useRun, type Phase } from './run';

const many = (n: number, one: string, more: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : more}`;

export function Count({ icon, n, what }: { icon: IconName; n: number; what: string }) {
  return (
    <div className="bring-count">
      <Icon name={icon} size={18} />
      <b className="tnum">{n.toLocaleString('en-IN')}</b>
      <span>{what}</span>
    </div>
  );
}

type No = Extract<Phase, { at: 'no' }>['why'];
const WHY: Record<No, string> = {
  none: 'There is no old library on this computer.',
  lost: 'The folder of the old Aven is on this computer, but its library is not in it. This does not mean that your notes are gone. Do not remove anything there.',
  open: 'The old Aven is open. Close the old Aven, then try again.',
  barred: 'This computer does not let Aven read the old library. Nothing in it was changed.',
  room: 'There is too little room on the disk to copy your old library. Free some space, then try again.',
  unreadable:
    'The old library is here, but it could not be read. This does not mean that your notes are gone. Nothing in it was changed.',
  empty:
    'The old library could be opened, but not one note was found in it. If you wrote notes in the old Aven, something is wrong with it. Nothing in it was changed.',
  cancelled: '',
};
const NO_FILE = 'This file could not be read as an export of the old Aven. The file was not changed.';
const WHY_CHOSEN: Record<'drive' | 'file', Partial<Record<No, string>>> = {
  drive: { none: 'There are no notes of the old Aven in this folder. Choose the folder "Aven Notes" itself.' },
  file: { unreadable: NO_FILE, empty: 'There is not one note in this file. The file was not changed.' },
};
const reason = (from: OldFrom, why: No) =>
  (from !== 'here' && WHY_CHOSEN[from][why]) ||
  WHY[why] +
    (from === 'here' && NOT_HERE.has(why)
      ? ' You can also bring in its copy from Google Drive: Settings, Import and export.'
      : '');

export function BringIn() {
  const set = useApp((s) => s.set);
  const { settings, setSetting } = useApp();
  const { phase, from, bring, stop, leave } = useRun();
  const [out, setOut] = useState<LeaveOut>({ empty: true, samples: true });
  const box = useDialog();
  useEffect(() => leave, [leave]);
  const close = () => {
    // Asked once at the start, and not again. One that only has to be closed first is asked for the next time.
    const answered = phase.at === 'found' || (phase.at === 'no' && phase.why !== 'open');
    if (answered && from === 'here' && !settings.oldAsked && !lastReport(settings)) {
      setSetting('oldAsked', true);
      set({ toast: { text: 'You can bring them in later: Settings, Import and export.' } });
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

  let title = 'Bring in your old notes';
  let body: ReactNode = null;
  let foot: ReactNode = <Button label="Close" onClick={close} />;
  const report = lastReport(settings);
  if (at === 'report' && report) {
    if (report.stopped) title = 'Stopped half-way';
    else if (report.notes.failed) title = 'Not every note came';
    else
      title = report.notes.added + report.notes.renewed + report.notes.beside ? 'Your notes are here' : 'Nothing new';
    return (
      <Frame title={title} box={box} close={close}>
        <Report report={report} close={close} />
      </Frame>
    );
  }
  if (at === 'looking')
    body = <p role="status">Aven is copying your old library and looking into the copy. This can take a minute.</p>;
  if (phase.at === 'no') {
    const size = (n: number) => (n < 1e9 ? `${Math.ceil(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`);
    const room = phase.need ? ` Aven needs ${size(phase.need)} for this.` : '';
    body = <p role="alert">{reason(from, phase.why) + room}</p>;
    foot = (
      <>
        <Button kind="quiet" label="Not now" onClick={close} />
        <Button kind="primary" label="Try again" onClick={() => openBringIn(from)} />
      </>
    );
  }
  if (phase.at === 'wrong') {
    body = <p role="alert">{phase.text}</p>;
    foot = (
      <>
        <Button kind="quiet" label="Close" onClick={close} />
        <Button kind="primary" label="Start again" onClick={() => openBringIn(from)} />
      </>
    );
  }
  if (phase.at === 'found') {
    const { look } = phase;
    const where =
      from === 'here'
        ? 'Aven found your old library on this computer. It will be copied. The old Aven and everything in it stay exactly as they are.'
        : from === 'drive'
          ? 'These are the notes in the Drive copy of the old Aven. Pictures, recordings, comments and older texts may be missing there. Nothing in the folder is changed.'
          : 'These are the notes in the export file. The file is not changed.';
    body = (
      <>
        <p>{where}</p>
        <div className="bring-counts">
          <Count icon="notes" n={look.notes} what={look.notes === 1 ? 'note' : 'notes'} />
          <Count icon="notebook" n={look.notebooks} what={look.notebooks === 1 ? 'notebook' : 'notebooks'} />
          <Count icon="picture" n={look.files} what="pictures and files" />
          <Count icon="pen" n={look.withInk} what="notes with pen marks" />
        </div>
        {look.here > 0 && <p>{many(look.here, 'note is', 'notes are')} here already and will be passed over.</p>}
        {look.empty > 0 && (
          <SettingRow
            name="Leave out empty notes"
            note={`${many(look.empty, 'note has', 'notes have')} no title, no words and no picture.`}
          >
            <Switch on={out.empty} label="Leave out empty notes" onToggle={(empty) => setOut({ ...out, empty })} />
          </SettingRow>
        )}
        {look.samples > 0 && (
          <SettingRow
            name="Leave out the old sample notes"
            note={`${many(look.samples, 'note', 'notes')} came with the old app. ${look.samples === 1 ? 'It goes' : 'They go'} to the trash.`}
          >
            <Switch
              on={out.samples}
              label="Leave out the old sample notes"
              onToggle={(samples) => setOut({ ...out, samples })}
            />
          </SettingRow>
        )}
      </>
    );
    foot = (
      <>
        <Button kind="quiet" label="Not now" onClick={close} />
        <Button kind="primary" label="Bring them in" onClick={() => void bring(out)} />
      </>
    );
  }
  if (phase.at === 'going') {
    const { done, total, stopping, ink } = phase;
    const share = total ? Math.floor((100 * done) / total) : 0;
    title = ink ? 'Placing your old pen marks' : 'Bringing in your old notes';
    const of = `${done.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`;
    body = (
      <>
        <p>
          {ink
            ? 'Each old page is laid out once more, to find the words under the marks. You can close this and go on writing.'
            : 'A safety copy of your library is made first. You can close this and go on writing.'}
        </p>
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
          {total ? `${of} ${ink ? 'notes with pen marks' : 'notes, pictures and files'}` : 'Getting ready'}
        </p>
      </>
    );
    foot = <Button label={stopping ? 'Stopping' : 'Stop'} disabled={stopping} onClick={stop} />;
  }
  return (
    <Frame title={title} box={box} close={close} foot={foot}>
      <div className="dialog-body">{body}</div>
    </Frame>
  );
}

export function Frame({
  title,
  box,
  close,
  children,
  foot,
}: {
  title: string;
  box: React.RefObject<HTMLElement | null>;
  close: () => void;
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <div className="scrim">
      <section ref={box} className="dialog bring" role="dialog" aria-modal="true" aria-label={title}>
        <header className="dialog-head">
          <h2>{title}</h2>
          <IconButton icon="close" label="Close" keys="Esc" onClick={close} />
        </header>
        {children}
        {foot && <footer className="dialog-foot">{foot}</footer>}
      </section>
    </div>
  );
}
