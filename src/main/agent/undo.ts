/* "Undo" of one entry of "What AI apps did", for the owner in Aven and for the app that made it: exactly what that
   change did, and nothing that was written after it. A note that was not changed since comes back to the byte. */

import { withHeadingIds } from '../../editor/openDoc';
import { takeBack } from '../../shared/agent/merge';
import type { NoteDoc } from '../../shared/doc/types';
import { beside, blockKey, nameOf, noteOf, sameDoc } from './content';
import { Refusal, type Deps, type Plan, type Who } from './types';

export interface UndoPlan {
  noteId: string | null;
  /** It puts the note into the trash. */
  trash: boolean;
  plan: () => Plan;
}

const KEPT = (n: number) =>
  n === 1
    ? 'One part that was changed since stays as it is now.'
    : `${n} parts that were changed since stay as they are now.`;

/** Whether this app made that change: online by its sign-in, on this computer by its name. */
const itsOwn = (by: Who, entry: { app: string; door: string; signin: string | null }) =>
  entry.door === by.door && (by.door === 'online' ? entry.signin === by.signin : entry.app === by.name);

/** `by` null: the owner. */
export function undoPlan(deps: Deps, changeId: string, by: Who | null): UndoPlan {
  const lib = () => deps.library();
  const entry = lib().aiEntry(changeId);
  if (!entry) throw new Refusal('There is no such change.');
  if (by !== null && !itsOwn(by, entry)) throw new Refusal('An app can take back only its own changes.');
  if (entry.undoneAt !== null) throw new Refusal('That change is taken back already.');
  const said = () => `Took back: ${entry.what.replace(/^Took back: /, '')}`;
  const noteId = entry.noteId;
  if (entry.undo.kind !== 'text') {
    return {
      // A change of a task or a notebook is no change of a note's own words or place.
      noteId: ['task', 'taskBack', 'tick', 'notebook', 'notebookBack'].includes(entry.undo.kind) ? null : noteId,
      trash: entry.undo.kind === 'trash',
      plan: () => ({
        kind: 'other',
        commit: () => ({ result: { ...lib().aiTakeBack(changeId, by, said()), undone: changeId } }),
      }),
    };
  }
  return {
    noteId,
    trash: false,
    plan: () => {
      const { entry: e, before, now } = lib().aiTextOf(changeId);
      const note = noteOf(lib(), e.noteId);
      const current = note.doc;
      const was = JSON.parse(before.doc) as NoteDoc;
      const left = e.after === null ? current : (JSON.parse(e.after) as NoteDoc);
      let next = was;
      let kept = 0;
      // Changed since: only what the change did goes back.
      if (now.doc !== e.after) {
        const merged = takeBack(current, withHeadingIds(was), left, blockKey);
        next = { ...current, content: merged.content };
        kept = merged.kept;
      }
      const undo = e.undo as { title?: string };
      let title = now.title;
      if (undo.title !== undefined && undo.title !== before.title) {
        if (now.title === undo.title) title = before.title;
        else kept += 1;
      }
      return {
        kind: 'text',
        rev: now.rev,
        base: current,
        next,
        ...(title === now.title ? {} : { title }),
        commit: (doc) => {
          // What says the same as before the change is written as it was, byte for byte.
          const back = { doc: sameDoc(doc, was) ? null : doc, title };
          const done = lib().aiTakeBackText(changeId, by, now.rev, back, said(), beside(doc, next));
          return {
            rev: done.rev,
            result: {
              undone: changeId,
              ...(done.change ? { change: done.change } : {}),
              note: note.id,
              title: nameOf({ title, firstLine: note.firstLine }),
              rev: done.rev,
              ...(kept ? { kept: KEPT(kept) } : {}),
            },
          };
        },
      };
    },
  };
}
