/* The numbers of the report: a new one, and one run added to another. */

import type { BroughtIn, OldFrom } from '../../shared/old';

export const newReport = (at: number, from: OldFrom): BroughtIn => ({
  at,
  from,
  seconds: 0,
  stopped: false,
  old: {
    notes: 0,
    inTrash: 0,
    notebooks: 0,
    spaces: 0,
    tasks: 0,
    searches: 0,
    pads: 0,
    pictures: 0,
    recordings: 0,
    documents: 0,
    drawings: 0,
    withInk: 0,
    comments: 0,
    versions: 0,
  },
  notes: {
    added: 0,
    renewed: 0,
    beside: 0,
    here: 0,
    empty: 0,
    samples: 0,
    samplesTrashed: 0,
    checked: 0,
    differ: 0,
    failed: 0,
  },
  files: { added: 0, missing: 0, unread: 0 },
  comments: { added: 0, unplaced: 0 },
  versions: 0,
  notebooks: 0,
  spaces: 0,
  tasks: 0,
  searches: 0,
  pads: 0,
  documents: [],
  loose: 0,
  unknown: [],
  look: [],
  unchanged: false,
});

/** The numbers of a run that was stopped, added to those of the one that went on. */
export function addUp(now: BroughtIn, before: BroughtIn): void {
  for (const k of ['added', 'renewed', 'beside', 'checked', 'differ'] as const) now.notes[k] += before.notes[k];
  now.notes.here = Math.max(0, now.notes.here - before.notes.added - before.notes.renewed - before.notes.beside);
  now.files.added += before.files.added;
  now.comments.added += before.comments.added;
  now.comments.unplaced += before.comments.unplaced;
  for (const k of ['versions', 'notebooks', 'spaces', 'tasks', 'searches', 'pads'] as const) now[k] += before[k];
}
