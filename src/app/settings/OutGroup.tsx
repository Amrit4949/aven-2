/* Settings, Import and export, the way out: all notes as Markdown or PDF, and everything as the Drive copy has it. */

import { useExport } from '../export/run';
import { useRun } from '../print/run';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { Button } from '../ui/controls';
import { SettingRow } from './SettingRow';

export function OutGroup() {
  const { going, markdown, everything, stop } = useExport();
  const printAll = async () => {
    const ids = await library.listIds({}, useApp.getState().sort);
    if (ids.length) void useRun.getState().open(ids);
    else useApp.getState().set({ toast: { text: 'There are no notes to print yet.' } });
  };
  const busy = going !== null;
  const why = busy ? 'An export is going on' : undefined;
  const num = (n: number) => n.toLocaleString('en-IN');
  return (
    <>
      <h3>Out of Aven</h3>
      {going && (
        <SettingRow
          name={going.what === 'everything' ? 'Exporting everything' : 'Exporting as Markdown'}
          note={going.total ? `${num(going.done)} of ${num(going.total)} notes` : 'Choose a folder, then it begins.'}
        >
          <Button label="Stop" onClick={stop} />
        </SettingRow>
      )}
      <SettingRow
        name="Everything"
        note="All notes, those in the trash too, with their history, pictures and files. “Bring back” takes it, here or on another computer."
      >
        <Button label="Export everything" disabled={busy} data-tip={why} onClick={() => void everything()} />
      </SettingRow>
      <SettingRow
        name="All notes as Markdown"
        note="Plain files that any program can read, by notebook, with their pictures."
      >
        <Button label="Export Markdown" disabled={busy} data-tip={why} onClick={() => void markdown({ all: true })} />
      </SettingRow>
      <SettingRow name="All notes as PDF" note="One file, with a list of the notes in front.">
        <Button label="Print or save" onClick={() => void printAll()} />
      </SettingRow>
    </>
  );
}
