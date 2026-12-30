/* What came of bringing in the old notes: numbers, and the few notes that are worth a look. */

import { useEffect, useMemo, useState } from 'react';
import {
  reportText,
  sumOfInk,
  type BroughtIn,
  type InkResult,
  type OldInkReport,
  type WorthALook,
} from '../../shared/old';
import { SettingRow } from '../settings/SettingRow';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Count } from './BringIn';
import { inkReport, openBringIn } from './run';

const num = (n: number) => n.toLocaleString('en-IN');
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
const MOST = 100;

type Row = { noteId: string; why: string; text: string };
const WHY: Record<WorthALook['why'], (n: number) => string> = {
  differs: () => 'Its letters are not exactly the old ones. Please compare it with the old Aven.',
  plain: () => 'The old text could not be read as usual. It came just as it was written.',
  missing: (n) =>
    `${many(n, 'picture or file is', 'pictures or files are')} not on this computer. The place is marked in the note.`,
  beside: () => 'You changed this note here and in the old Aven. This is the old one; yours is as it was.',
  cut: () => 'The file in Drive is shorter or longer than it says. Part of the note may be missing.',
  older: () =>
    'The old Aven has another text of this note, with an older time. It is in History (Note options); the newer one stays.',
  trashed: () => 'It was changed in the old Aven or taken out of its trash, and lies in the trash here.',
};

/** "13 notes with pen marks: 214 pen lines made real, 96 marks kept on their words, 30 shown on a picture. 2 notes shown as pictures." */
export function inkLine(ink: OldInkReport | null): string | null {
  const { notes, lines, kept, doubtful, shown } = sumOfInk(ink);
  if (!notes) return null;
  const made = [
    lines && many(lines, 'pen line made real', 'pen lines made real'),
    kept && `${many(kept, 'mark', 'marks')} kept on ${kept === 1 ? 'its word' : 'their words'}`,
    doubtful && `${num(doubtful)} shown on a picture`,
  ].filter(Boolean);
  const pictures = shown.length && `${many(shown.length, 'note', 'notes')} shown as pictures`;
  return `${many(notes, 'note', 'notes')} with pen marks: ${[made.join(', '), pictures].filter(Boolean).join('. ')}.`;
}
const ANSWER = 'Look at its end, under "The old page with its pen marks".';
const inkRow = (n: InkResult): Row | null => {
  const text =
    n.how === 'shown'
      ? n.touched
        ? `You changed this note here, so its old pen marks are shown as pictures. ${ANSWER}`
        : `It is not sure which words its old pen marks belong to, so they are shown as pictures. ${ANSWER}`
      : n.pictured
        ? `It is not sure where ${many(n.pictured, 'old pen mark belongs', 'old pen marks belong')}, so ${n.pictured === 1 ? 'it is shown on a picture' : 'they are shown on pictures'}. ${ANSWER}`
        : n.unread
          ? `${many(n.unread, 'old pen mark', 'old pen marks')} could not be read.`
          : null;
  return text ? { noteId: n.noteId, why: 'ink', text } : null;
};

export function Report({ report: r, close }: { report: BroughtIn; close: () => void }) {
  const openNote = useApp((s) => s.openNote);
  const [copied, setCopied] = useState(false);
  const ink = useApp((s) => inkReport(s.settings));
  const placed = sumOfInk(ink);
  const look: Row[] = useMemo(
    () => [
      ...r.look.map((l) => ({ noteId: l.noteId, why: l.why, text: WHY[l.why](l.n ?? 0) })),
      ...Object.values(ink?.notes ?? {})
        .map(inkRow)
        .filter((l) => l !== null),
    ],
    [r, ink],
  );
  const titles = useTitles(look);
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
    inkLine(ink),
    r.old.withInk > placed.notes &&
      !Object.keys(ink?.notes ?? {}).length &&
      `${many(r.old.withInk, 'note has', 'notes have')} pen marks. They are kept, and get their place at the next start.`,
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
        {(look.length > 0 || r.documents.length > 0) && <h3>Worth a look</h3>}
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
          onClick={() => void navigator.clipboard.writeText(reportText(r, ink)).then(() => setCopied(true))}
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
export function useTitles(look: { noteId: string }[]): Record<string, string> {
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
