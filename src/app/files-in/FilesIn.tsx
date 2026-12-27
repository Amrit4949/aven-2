/* "38 notes, 112 pictures, into Polity." before anything is written; how far it is; and what came. */

import { useEffect, type ReactNode } from 'react';
import { TROUBLE_SAYS, type ImportLook, type Problem } from '../../shared/import/types';
import { Count, Frame } from '../old/BringIn';
import { SettingRow } from '../settings/SettingRow';
import { useApp } from '../state/app';
import { Button, Switch } from '../ui/controls';
import { Popover, useLayer, useMenu } from '../ui/layers';
import { MovePicker, type Destination } from '../ui/pickers';
import { useDialog } from '../ui/useDialog';
import { useFilesIn } from './run';

const num = (n: number) => n.toLocaleString('en-IN');
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
/** So many folders are named. What is worth a look is named to the last one: the box scrolls. */
const SHOWN = 12;

function Trouble({ problems, more }: { problems: Problem[]; more: number }) {
  if (!problems.length) return null;
  return (
    <>
      <h3>Worth a look</h3>
      <ul className="bring-lines">
        {problems.map((p) => (
          <li key={`${p.name}|${p.what}`}>
            <b>{p.name}</b> {TROUBLE_SAYS[p.what]}
          </li>
        ))}
        {more > 0 && <li>and {many(more, 'other', 'others')}</li>}
      </ul>
    </>
  );
}

function Into({ into, onPick }: { into: Destination; onPick: (to: Destination) => void }) {
  const notebooks = useApp((s) => s.notebooks);
  const menu = useMenu();
  const name = 'name' in into ? into.name : (notebooks.find((b) => b.id === into.id)?.name ?? 'Inbox');
  return (
    <SettingRow name="Into the notebook" note="Folders become notebooks of their own name.">
      <Button icon="notebook" label={name} aria-haspopup="menu" data-first="" onClick={menu.toggle} />
      {menu.anchor && (
        <Popover at={menu.anchor} onClose={menu.close} placement="bottom-end">
          <MovePicker
            current={'id' in into ? into.id : null}
            onPick={(to) => {
              menu.close();
              onPick(to);
            }}
          />
        </Popover>
      )}
    </SettingRow>
  );
}

/** "38 notes, 112 pictures, into Polity." */
function promise(look: ImportLook, into: string, again: boolean): string {
  const notes = look.notes + (again ? look.already : 0);
  if (!notes) return look.already ? 'All of this was brought in before.' : 'Nothing here can be brought in.';
  const parts = [many(notes, 'note', 'notes')];
  if (look.pictures) parts.push(many(look.pictures, 'picture', 'pictures'));
  if (look.files) parts.push(many(look.files, 'file', 'files'));
  return `${parts.join(', ')}, into ${into}.`;
}

function Bar({ done, total, label }: { done: number; total: number; label: string }) {
  const share = total ? Math.floor((100 * done) / total) : 0;
  return (
    <div
      className="bring-bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={share}
    >
      <i style={{ width: `${share}%` }} />
    </div>
  );
}

export function FilesIn() {
  const set = useApp((s) => s.set);
  const notebooks = useApp((s) => s.notebooks);
  const openNote = useApp((s) => s.openNote);
  const { phase, into, again, setInto, setAgain, bring, stop, close } = useFilesIn();
  const box = useDialog();
  useLayer(close);
  const { at } = phase;
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('.dialog-foot .btn-primary, .dialog-foot .btn')?.focus();
  }, [at, box]);

  let title = 'Bring in files';
  let body: ReactNode = null;
  let foot: ReactNode = <Button label="Close" onClick={close} />;
  if (phase.at === 'looking') {
    body = (
      <>
        <p role="status">Looking at the files. Nothing is written yet.</p>
        <Bar done={phase.done} total={phase.total} label="How far it has looked" />
      </>
    );
    foot = <Button label="Cancel" onClick={close} />;
  }
  if (phase.at === 'wrong') body = <p role="alert">{phase.text}</p>;
  if (phase.at === 'ready') {
    const { look } = phase;
    const name = 'name' in into ? into.name : (notebooks.find((b) => b.id === into.id)?.name ?? 'Inbox');
    const nothing = !(look.notes + (again ? look.already : 0));
    body = (
      <>
        <p role="status">
          <b>{promise(look, name, again)}</b>
        </p>
        <p>From “{look.from}”. The files are only read, and no note you have is changed.</p>
        <Into into={into} onPick={setInto} />
        {look.folders.length > 0 && (
          <p>
            Folders that become notebooks: {look.folders.slice(0, SHOWN).join(', ')}
            {look.folders.length > SHOWN && ` and ${many(look.folders.length - SHOWN, 'other', 'others')}`}.
          </p>
        )}
        {look.already > 0 && (
          <SettingRow
            name="Bring in again what was brought in before"
            note={`${many(look.already, 'note was', 'notes were')} brought in before. Left off, ${look.already === 1 ? 'it is' : 'they are'} passed over.`}
          >
            <Switch on={again} label="Bring in again what was brought in before" onToggle={setAgain} />
          </SettingRow>
        )}
        <Trouble problems={look.problems} more={look.more} />
      </>
    );
    foot = (
      <>
        <Button kind="quiet" label="Cancel" onClick={close} />
        <Button
          kind="primary"
          label="Bring in"
          disabled={nothing}
          data-tip={nothing ? 'There is nothing to bring in' : undefined}
          onClick={() => void bring()}
        />
      </>
    );
  }
  if (phase.at === 'going') {
    title = 'Bringing in';
    body = (
      <>
        <p>A safety copy of your library is made first. You can close this and go on writing.</p>
        <Bar done={phase.done} total={phase.total} label="How far it has got" />
        <p className="tnum" role="status">
          {many(phase.notes, 'note', 'notes')} so far
        </p>
      </>
    );
    foot = <Button label={phase.stopping ? 'Stopping' : 'Stop'} disabled={phase.stopping} onClick={stop} />;
  }
  if (phase.at === 'report') {
    const { report } = phase;
    title = report.stopped ? 'Stopped half-way' : report.notes ? 'Brought in' : 'Nothing new';
    body = (
      <>
        <div className="bring-counts">
          <Count icon="notes" n={report.notes} what={report.notes === 1 ? 'note' : 'notes'} />
          <Count icon="picture" n={report.pictures} what={report.pictures === 1 ? 'picture' : 'pictures'} />
          <Count icon="file" n={report.files} what={report.files === 1 ? 'file' : 'files'} />
        </div>
        {report.stopped && <p>What came before “Stop” stays. Bring the same files in again to get the rest.</p>}
        {report.notebooks.length > 0 && (
          <p>
            In: {report.notebooks.slice(0, SHOWN).join(', ')}
            {report.notebooks.length > SHOWN && ` and ${many(report.notebooks.length - SHOWN, 'other', 'others')}`}.
          </p>
        )}
        {report.already > 0 && <p>{many(report.already, 'note was', 'notes were')} here before and passed over.</p>}
        {report.trashed > 0 && <p>{many(report.trashed, 'note was', 'notes were')} in the trash, and went there.</p>}
        <Trouble problems={report.problems} more={report.more} />
      </>
    );
    foot = (
      <>
        {report.first && (
          <Button
            label="Open the first"
            onClick={() => {
              const id = report.first!;
              close();
              set({ dialog: null });
              void openNote(id);
            }}
          />
        )}
        <Button kind="primary" label="Done" onClick={close} />
      </>
    );
  }
  return (
    <Frame title={title} box={box} close={close} foot={foot}>
      <div className="dialog-body">{body}</div>
    </Frame>
  );
}
