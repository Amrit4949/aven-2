# Phase 02: bring in the old notes

**Goal.** Everything the old Aven holds is in the new one, every word checked against the original, and the old one is exactly as it was. It can be done again later without harm.

**Read.** `docs/old-aven.md`, `reference/README.md` and its three files, `src/shared/legacy/`, `test/legacy.test.ts`, `test/words.ts`, `src/main/library/library.ts`, `mockups/main.tsx` (`BringIn`, `Report`).

**The owner gets.** At the first start: "Aven found your old library on this computer", one press, a bar that moves, and a report. Later the same under Settings, Import and export, "Bring in again".

## The shape between old and new

`src/main/old/types.ts`. Three readers give the same thing, and one writer takes it.

```ts
export interface OldLibrary {
  notes: OldNote[];                 // the records as they were, without pictures
  notebooks: OldNotebook[]; tasks: OldTask[]; meta: Record<string, unknown>;
  attachments: string[];            // ids
  one: (id: string) => Promise<{ facts: Record<string, unknown>; bytes: Uint8Array | null } | null>;
  unchanged: () => boolean;
  close: () => void;                // also removes the work folder this phase made
}
```

- `profile.ts`: the reader in `reference/`, turned into TypeScript. The work folder is `userData/OldWork`. **Register the scheme `app` in the one call in `main.ts`.**
- `drive.ts`: a folder "Aven Notes" the owner picks. `readNoteFile` for each `.md`; pictures from `attachments/`; ink from `ink/`; notebooks by name; spaces and order from `aven-structure.json`. Say in the dialog that this copy may lack pictures, and use it only if there is no old library.
- `bundle.ts`: `aven-export.json`, format 1.

`AVEN_OLD` names the old folder in tests; it counts only together with `AVEN_PROFILE`.

## Steps

1. **Ready?** `'old.look'` answers `{ notes, notebooks, files, withInk, empty, samples, inTrash }` or why not: no old library; the old Aven is open (its `lockfile` or a `LOCK` file of its database cannot be opened for writing, or a file changed while it was copied): "Close the old Aven, then try again"; too little room on the disk (three times the old folder, `fs.statfs`).

2. **Migration 2**: `legacy` gets `rev INTEGER`, the `rev` of the new note when it was brought.

3. **One note, whole or not at all**: `Library.bringNote(from)` in one `tx`: note, tags, comments, versions and the `legacy` row together.
   - Notes keep their old id, so links, tasks and comments fit without a second pass.
   - Files first: each picture, sound and document through `addFile`; `legacy('file', oldId)` holds the new id. Words the old app had read in a picture go into `files.words`.
   - A `drawing` becomes an SVG file on a white ground, made with `pathsOf(strokes, 16, 10)` and the White colours, and its strokes are kept in `files.data` for phase 07. If its record, or a picture's, says that it lies over a picture, put the strokes on that picture's `ink` instead (`x * 1000 / width`). How the old app marked this is not known: print the field names of real records on the owner's computer first.
   - The text: `readBody(body, { resolveNote })`. `resolveNote(title)` looks in the same notebook first, then takes the one changed last. Then walk the document and put the new file ids in place of the old. A picture that is missing keeps its old id, shows "This picture is not on this computer", and is listed; a later run that finds it puts it in place.
   - `boxes`: at the end of the note, one callout each: its title in bold, then its text. `recordings`: at the end, one line of chips. A document that no note mentions: into the report.
   - Look: `wide`, `extrawide`, `canvas`, `full` become Wide; ruled and grid stay; slab becomes serif, script and handwritten become sans; `textSize` to the nearest of `NOTE_SIZES`.
   - `pinned`, and the spaces' `pinnedNoteIds`: `pinnedAt = updatedAt`. `deleted`: `trashedAt = updatedAt`. Times are kept to the millisecond.
   - `comments`: a row each, and the `comment` mark on the first place where the quoted words stand, also when they run over several marks. `revisions`: into `versions`, why "from the old Aven".
   - `kind: 'clip'` with its address as `source`.

4. **Check each one at once.** Move `letters`, `visible`, `rawWords` from `test/words.ts` to `src/shared/legacy/check.ts`. Read the note again from the library and compare letter by letter with the old body. Not the same: keep the note, and list it.

5. **Left out.** With the switches of the dialog on: a note with no title, no words, no picture, no box, no recording and no ink is only kept in `legacy`. Samples (`id` like `n-welcome`, not like a uuid) go to the trash, so words added to them are not lost; their tasks `t-consent`, `t-draft`, `t-lab` are left out.

6. **Beside the notes.** Notebooks in `notebookOrder` (`nb-inbox` is `inbox`; one with the same name that is here already is used); spaces (a notebook in two spaces goes to the first); tasks with `dueDate` as a day; `savedSearches` into `searches`. Scratch pads: the setting `scratchPads` (what stands in `scratchPad` becomes the first), and on Home small tabs over the pad when there is more than one, with + and rename.

7. **Order and time.** A safety copy named `before-bringing-in-<time>.db` first. Then notebooks, files, notes, the rest. After each note let the main process breathe (`setImmediate`), and send `News { about: 'old', done, total }`. It can be stopped after any note and goes on where it was.

8. **Again.** Skip a note whose old `updatedAt` is the one in `legacy`. If it changed in the old app: untouched here since (`rev` the same), save the new text over it with a version kept; touched here too, add a new note "… (from the old Aven)". Keep each later record as `legacy(kind, 'id@updatedAt')`; never overwrite one.

9. **Report**, saved as the setting `broughtIn`, shown at once and later: counts, "Worth a look" with a button to each note, "Copy report" with **numbers only, no titles and no words**, so it can be sent to whoever helps. End with `unchanged()`: "The old Aven is as it was."

10. **Never bring** the AI key, the Supabase settings, the theme. Phase 11 fetches the key by itself.

## Tests

- `test/old.test.ts`, on plain records: each kind above; times; a box, a missing picture, a linked picture, two notes of one title, Hindi; the same twice gives the same library; changed in one place, in the other, in both.
- `test/app/old.mjs`: makes a stand-in with `reference/make-old-profile.cjs`, 300 extra notes, starts the app, presses "Bring them in", and compares the library with the records. Fingerprint of the old folder the same. A second run adds nothing. Stopping in the middle and going on ends the same.

## On the owner's computer

This is the first time a real old library is read. Ask the owner to: close the old Aven; install; press "Bring them in"; press "Copy report" and send it. Compare its numbers with the old app's own. **Do not ask for notes, titles or files.** If the old app's `Library` has field names the reader does not know, the report lists the names.

## Done when

- [ ] In the stand-in every record of every kind arrives, and every letter is the same.
- [ ] A second run changes nothing; edits made here are never lost.
- [ ] The old folder has the same fingerprint, on Windows too.
- [ ] The owner's own report shows all notes checked, or names those that are not.

**Not now.** Placing pen marks: phase 03. Until then the report says "15 notes have pen marks. They are kept and come next."
