/* What came of bringing notes back: numbers, what could not be read, and the few notes that are worth a look. */

import { useMemo, useState, type RefObject } from 'react';
import { backText, cameIn, unreadIn, type BackRow, type BroughtBack } from '../../shared/back';
import { Count, Frame } from '../old/BringIn';
import { useTitles } from '../old/Report';
import { SettingRow } from '../settings/SettingRow';
import { useApp } from '../state/app';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';

const num = (n: number) => n.toLocaleString('en-IN');
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
const MOST = 100;
const WHY: Record<BackRow['why'], (n: number) => string> = {
  newer: () => 'The copy held a later text. It is here now, and the one from before is in History.',
  older: () => 'The text here is the later one and stays. The one of the copy is in History.',
  trashed: () => 'It got a later text from the copy, and is in the trash here.',
  missing: (n) => `${many(n, 'picture or file', 'pictures or files')} of it did not come. The place is marked.`,
};

/** What could not be read now, in one sentence; empty if all could. */
export function unreadLine(r: BroughtBack): string {
  const parts = [
    r.notes.unread && many(r.notes.unread, 'note', 'notes'),
    r.files.unread && many(r.files.unread, 'picture or file', 'pictures and files'),
    r.places === 'unread' && 'the list of notebooks and tasks',
    r.history === 'unread' && 'the older texts',
  ].filter(Boolean);
  if (!parts.length) return '';
  const last = parts.pop();
  return `${parts.length ? `${parts.join(', ')} and ` : ''}${last} could not be read now.`.replace(/^./, (c) =>
    c.toUpperCase(),
  );
}

export function BackReport({
  report: r,
  box,
  close,
  again,
}: {
  report: BroughtBack;
  box: RefObject<HTMLElement | null>;
  close: () => void;
  again: () => void;
}) {
  const openNote = useApp((s) => s.openNote);
  const copyOff = useApp((s) => (s.settings.drive as { on?: boolean } | null | undefined)?.on !== true);
  const [copied, setCopied] = useState(false);
  const look = useMemo(() => r.look.map((l) => ({ noteId: l.noteId, why: l.why, text: WHY[l.why](l.n ?? 0) })), [r]);
  const titles = useTitles(look);
  const came = cameIn(r);
  const put = r.notes.added + r.notes.newer;
  const good = r.notes.checked === put;
  const unread = unreadIn(r);
  const damaged = r.notes.damaged + r.files.damaged + Number(r.places === 'damaged') + Number(r.history === 'damaged');
  const lines = [
    r.notes.newer && `${many(r.notes.newer, 'note has', 'notes have')} a later text from the copy now. The one from before is in History.`, // prettier-ignore
    r.notes.older && `${many(r.notes.older, 'note', 'notes')} here ${r.notes.older === 1 ? 'is' : 'are'} later than in the copy and ${r.notes.older === 1 ? 'stays' : 'stay'}. The other text is in History.`, // prettier-ignore
    r.notes.same && `${many(r.notes.same, 'note was', 'notes were')} here already, just the same.`,
    r.versions && `${many(r.versions, 'older text', 'older texts')} can be found in History.`,
    ['none', 'used', 'later', 'left'].includes(r.history) && came > 0 && 'The older texts under History did not come along.', // prettier-ignore
    r.pads &&
      `${many(r.pads, 'text', 'texts')} typed on Home there ${r.pads === 1 ? 'is' : 'are'} in the scratch pads.`,
    damaged && `${many(damaged, 'file', 'files')} in the folder ${damaged === 1 ? 'is' : 'are'} damaged or ${damaged === 1 ? 'was' : 'were'} changed, and did not come.`, // prettier-ignore
    r.files.missing && `${many(r.files.missing, 'picture or file is', 'pictures and files are')} not in the copy.`,
    'The folder was only read.',
    copyOff && 'The Drive copy is off on this computer. Settings, Drive copy switches it on.',
  ].filter((l): l is string => Boolean(l));

  const title = r.stopped
    ? 'Stopped half-way'
    : unread
      ? 'Not all of it could be read'
      : came
        ? 'Your notes are back'
        : 'Nothing new';
  return (
    <Frame title={title} box={box} close={close}>
      <div className="dialog-body">
        {r.stopped && <p>What came until then is here and whole. The rest can follow, from where it stopped.</p>}
        {unread > 0 && (
          <div className="bring-good is-mixed" role="alert">
            <Icon name="cloudWait" size={20} />
            <div>
              <b>{unreadLine(r)}</b>
              <p>
                Perhaps they are only in the cloud. Connect this computer, wait for Google Drive, then bring back again:
                only what is missing comes.
              </p>
            </div>
          </div>
        )}
        {put > 0 && (
          <div className={good ? 'bring-good' : 'bring-good is-mixed'}>
            <Icon name={good ? 'check' : 'info'} size={20} />
            <div>
              <b>
                {num(r.notes.checked)} of {many(put, 'note', 'notes')}
                {good ? ', every word checked' : ' are the same, letter by letter'}
              </b>
              <p>Each was read again here and compared with the copy, letter by letter.</p>
            </div>
          </div>
        )}
        {came > 0 && (
          <div className="bring-counts">
            <Count icon="notes" n={came} what={came === 1 ? 'note' : 'notes'} />
            <Count icon="notebook" n={r.notebooks} what={r.notebooks === 1 ? 'notebook' : 'notebooks'} />
            <Count icon="picture" n={r.files.added} what="pictures and files" />
            <Count icon="task" n={r.tasks} what={r.tasks === 1 ? 'task' : 'tasks'} />
          </div>
        )}
        <ul className="bring-lines">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {look.length > 0 && <h3>Worth a look</h3>}
        {look.slice(0, MOST).map((l) => (
          <SettingRow key={`${l.noteId} ${l.why}`} name={titles[l.noteId] ?? 'A note'} note={l.text}>
            <Button
              label="Open"
              onClick={() => {
                close();
                openNote(l.noteId);
              }}
            />
          </SettingRow>
        ))}
        {look.length > MOST && <p>And {num(look.length - MOST)} more. Copy report has their number.</p>}
      </div>
      <footer className="dialog-foot">
        <Button
          kind="quiet"
          icon={copied ? 'check' : 'copy'}
          label={copied ? 'Copied, numbers only' : 'Copy report'}
          data-tip="Only numbers, no titles and no words"
          onClick={() => void navigator.clipboard.writeText(backText(r)).then(() => setCopied(true))}
        />
        {r.stopped || unread > 0 ? (
          <>
            <Button label="Close" onClick={close} />
            <Button kind="primary" label="Bring back again" onClick={again} />
          </>
        ) : (
          <Button kind="primary" label="Start writing" onClick={close} />
        )}
      </footer>
    </Frame>
  );
}
