/* What came of bringing in the old notes: numbers, and the few notes that are worth a look. */

import { useEffect, useState } from 'react';
import { reportText, type BroughtIn, type WorthALook } from '../../shared/old';
import { SettingRow } from '../settings/SettingRow';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Count } from './BringIn';
import { openBringIn } from './run';

const num = (n: number) => n.toLocaleString('en-IN');
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
const MOST = 100;

const WHY: Record<WorthALook['why'], (n: number) => string> = {
  differs: () => 'Its letters are not exactly the old ones. Please compare it with the old Aven.',
  plain: () => 'The old text could not be read as usual. It came just as it was written.',
  missing: (n) =>
    `${many(n, 'picture or file is', 'pictures or files are')} not on this computer. The place is marked in the note.`,
  beside: () => 'You changed this note here and in the old Aven. This is the old one; yours is as it was.',
  cut: () => 'The file in Drive is shorter or longer than it says. Part of the note may be missing.',
  trashed: () => 'It was changed in the old Aven, and is in the trash here.',
};

export function Report({ report: r, close }: { report: BroughtIn; close: () => void }) {
  const openNote = useApp((s) => s.openNote);
  const [copied, setCopied] = useState(false);
  const titles = useTitles(r.look);
  const came = r.notes.added + r.notes.renewed + r.notes.beside;
  const good = came > 0 && !r.notes.differ && !r.notes.failed;

  const lines = [
    r.notes.here && `${many(r.notes.here, 'note was', 'notes were')} here already.`,
    r.notes.empty && `${many(r.notes.empty, 'empty note was', 'empty notes were')} left out.`,
    r.notes.samplesTrashed
      ? `${many(r.notes.samplesTrashed, 'sample note of the old app is', 'sample notes of the old app are')} in the trash.`
      : r.notes.samples && `${many(r.notes.samples, 'sample note', 'sample notes')} of the old app came along.`,
    r.notes.failed && `${many(r.notes.failed, 'note', 'notes')} could not be written. Bring in again to try once more.`,
    r.files.unread &&
      `${many(r.files.unread, 'picture or file', 'pictures or files')} could not be read in the old library.`,
    r.comments.added && `${many(r.comments.added, 'comment', 'comments')} came along.`,
    r.versions && `${many(r.versions, 'older text', 'older texts')} can be found in History.`,
    r.old.withInk && `${many(r.old.withInk, 'note has', 'notes have')} pen marks. They are kept and come next.`,
    r.loose && `${many(r.loose, 'picture or recording', 'pictures or recordings')} in no note. Kept in the library.`,
    r.unknown.length && 'The old app wrote some things that this Aven does not know. Copy report names them.',
  ].filter((l): l is string => Boolean(l));

  return (
    <>
      <div className="dialog-body">
        {r.stopped && <p>What came until then is here and whole. The rest can follow, from where it stopped.</p>}
        {came > 0 && (
          <div className={good ? 'bring-good' : 'bring-good is-mixed'}>
            <Icon name={good ? 'check' : 'info'} size={20} />
            <div>
              <b>
                {num(r.notes.checked)} of {many(came + r.notes.failed, 'note', 'notes')}
                {good ? ', every word checked' : ' are the same, letter by letter'}
              </b>
              <p>
                {good
                  ? 'Each note was read again after copying and compared with the old one, letter by letter.'
                  : 'Each was read again after copying and compared with the old one. The others need a look.'}
              </p>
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
          <li>
            {r.unchanged
              ? r.from === 'here'
                ? 'The old Aven is as it was.'
                : 'What was read is as it was.'
              : 'The old library changed while this ran. Perhaps the old Aven was open. Bring in again to be sure.'}
          </li>
        </ul>
        {(r.look.length > 0 || r.documents.length > 0) && <h3>Worth a look</h3>}
        {r.look.slice(0, MOST).map((l) => (
          <SettingRow key={`${l.noteId} ${l.why}`} name={titles[l.noteId] ?? 'A note'} note={WHY[l.why](l.n ?? 0)}>
            <Button
              label="Open"
              onClick={() => {
                close();
                openNote(l.noteId);
              }}
            />
          </SettingRow>
        ))}
        {r.look.length > MOST && <p>And {num(r.look.length - MOST)} more. Copy report has their number.</p>}
        {r.documents.length > 0 && (
          <SettingRow
            name={`${many(r.documents.length, 'document', 'documents')} that no note mentions`}
            note={`Kept in the library: ${r.documents.slice(0, 20).join(', ')}${r.documents.length > 20 ? ' and more' : ''}`}
          >
            {null}
          </SettingRow>
        )}
      </div>
      <footer className="dialog-foot">
        <Button
          kind="quiet"
          icon={copied ? 'check' : 'copy'}
          label={copied ? 'Copied, numbers only' : 'Copy report'}
          data-tip="Only numbers, no titles and no words"
          onClick={() => void navigator.clipboard.writeText(reportText(r)).then(() => setCopied(true))}
        />
        {r.stopped ? (
          <Button kind="primary" label="Go on" onClick={() => openBringIn(r.from)} />
        ) : (
          <Button kind="primary" label="Start writing" onClick={close} />
        )}
      </footer>
    </>
  );
}

/** The report holds only ids, so the titles are asked for when it is shown. */
function useTitles(look: WorthALook[]): Record<string, string> {
  const [titles, setTitles] = useState<Record<string, string>>({});
  useEffect(() => {
    let left = false;
    void (async () => {
      const found: Record<string, string> = {};
      for (const { noteId } of look.slice(0, MOST)) {
        if (found[noteId]) continue;
        const note = await library.readNote(noteId).catch(() => null);
        if (left) return;
        found[noteId] = note?.title || note?.firstLine.slice(0, 60) || 'Untitled';
      }
      setTitles(found);
    })();
    return () => {
      left = true;
    };
  }, [look]);
  return titles;
}
