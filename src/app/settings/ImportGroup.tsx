/* Settings, Import and export: the old Aven, and the way out (OutGroup). Files in come with phase 13's second
   half. */

import { useEffect, useState } from 'react';
import { inkLine } from '../old/Report';
import { inkReport, lastReport, openBringIn, useRun } from '../old/run';
import { useApp } from '../state/app';
import { ask } from '../state/ask';
import { Button } from '../ui/controls';
import { OutGroup } from './OutGroup';
import { SettingRow } from './SettingRow';

export function ImportGroup() {
  const { settings, set } = useApp();
  const phase = useRun((s) => s.phase);
  const report = useRun((s) => s.report);
  const place = useRun((s) => s.place);
  const notHere = useRun((s) => s.notHere);
  const [here, setHere] = useState<boolean | null>(null);
  useEffect(() => {
    void ask('old.find').then((f) => setHere(f.here));
  }, []);
  const last = lastReport(settings);
  const going = phase.at === 'going';
  const marks = inkLine(inkReport(settings));
  const day = last && new Date(last.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
  const other = here === false || notHere;
  const instead = other ? undefined : 'Not needed: the old library on this computer holds more.';
  return (
    <>
      <OutGroup />
      <h3>The old Aven</h3>
      {going && (
        <SettingRow
          name={phase.ink ? 'Placing your old pen marks' : 'Bringing in your old notes'}
          note={`${phase.done.toLocaleString('en-IN')} of ${phase.total.toLocaleString('en-IN')}`}
        >
          <Button label="Show" onClick={() => set({ dialog: 'bring' })} />
        </SettingRow>
      )}
      <SettingRow
        name="From this computer"
        note={
          here === false
            ? 'There is no old library on this computer.'
            : notHere
              ? 'It could not be read the last time. Press the button to see why.'
              : last
                ? 'Adds what is new there since the last time. What you changed here stays.'
                : 'Your notes from the old Aven. It stays exactly as it is.'
        }
      >
        <Button
          label={last ? 'Bring in again' : 'Bring in'}
          disabled={!here || going}
          onClick={() => openBringIn('here')}
        />
      </SettingRow>
      <SettingRow
        name="From its copy in Google Drive"
        note={instead ?? 'The folder "Aven Notes". Some pictures and recordings may be missing there.'}
      >
        <Button label="Choose folder" disabled={!other || going} onClick={() => openBringIn('drive')} />
      </SettingRow>
      <SettingRow name="From its export file" note={instead ?? 'The file aven-export.json.'}>
        <Button label="Choose file" disabled={!other || going} onClick={() => openBringIn('file')} />
      </SettingRow>
      {last && (
        <SettingRow
          name="Last report"
          note={`${day}: ${(last.notes.added + last.notes.renewed + last.notes.beside).toLocaleString('en-IN')} notes came in.`}
        >
          <Button label="See report" disabled={going} onClick={report} />
        </SettingRow>
      )}
      {marks && (
        <SettingRow name="Place old pen marks again" note={`${marks} A note you have written in since is left alone.`}>
          <Button label="Place again" disabled={going} onClick={() => void place(true)} />
        </SettingRow>
      )}
    </>
  );
}
