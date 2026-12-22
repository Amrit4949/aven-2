# Phase 01: a library that looks after itself

**Goal.** Whatever goes wrong, Aven says so in plain words, keeps the words, and offers the way back.

**Read.** `docs/architecture.md`, `src/main/main.ts`, `src/main/library/` (all), `src/app/state/saver.ts`, `src/app/note/useOpenNote.ts`, `mockups/main.tsx` (group Library).

**The owner gets.** Trash in Settings, with Restore. History of every note. A list of safety copies to look into. A clear message, never silence, when something cannot be saved.

*May take two sessions: stop after step 5, with everything green.*

## Steps

1. **The second door, and news.** In `src/shared/api.ts`:

   ```ts
   export interface AppApi {                       // one line per call, more with each phase
     'library.state': () => LibraryState;          // { ok: true } | { ok: false, why: 'damaged' | 'newer', copies: Copy[] }
     'library.copies': () => Copy[];               // { name, day, bytes, notes }
     'library.copyNow': () => Promise<Copy>;
     'library.recover': (name: string) => Promise<Recovered>;
     'library.openFolder': () => void;
     'copy.list': (name: string, query: string) => NoteHead[];
     'copy.read': (name: string, id: string) => Note;
     'copy.take': (name: string, id: string) => string;
     'note.rescue': (noteId: string, notebookId: string, change: NoteChange) => void;
   }
   export type News = { about: 'trouble'; text: string };
   ```

   Move the window out of `main.ts` into `src/main/window.ts`, and both doors into `src/main/doors.ts` (sender checked, name checked). The bridge gets `ask(name, args)` and `onNews(hear)`. The window gets `ask` in `src/app/state/ask.ts`, typed by `AppApi`.

2. **Errors that say what to do.** `src/main/library/trouble.ts`: `why(error): 'full' | 'damaged' | 'locked' | 'missing' | 'other'`. SQLite gives `error.errcode`: 13 full, 11 and 26 damaged, 5 and 6 locked; files give `error.code` `ENOSPC`, `EBUSY`, `EPERM`, `ENOENT`. The library door throws `new Error('[full] …')`; `src/app/state/library.ts` turns it into `{ why, message }`. `SaveState` `'trouble'` carries the why. While it lasts, a bar stands over the note: "The disk is full. Your last words are only in this window until there is room." and what to do. It goes by itself when a save works. News about trouble shows in the same bar with a close button.

3. **Closing with unsaved words.** `beforeClosing` (Home's fields) stays as it is. `openNoteSaver.flush` answers `boolean`: nothing left to save. `flushed` carries it. If false, the window first calls `note.rescue`, which writes `Library/rescue/<time>-<noteId>.json`. Then main asks with `dialog.showMessageBox`: "Your last words are not saved yet." [Keep Aven open] [Close anyway]. If the window does not answer within 4 s: "Aven does not answer." [Wait] [Close anyway]. At the next start each rescue file becomes a note "… (rescued)" in its notebook, is moved to `rescue/done/`, and a toast says so.

4. **A start that checks itself.** On opening, write `Library/open`; on a clean close remove it. If it is there at the start, run `PRAGMA quick_check(1)` once the window is shown. If opening throws, or the check fails: `library.state` answers `damaged`, and the window shows `src/app/recover/Recover.tsx` instead of the app. A library from a newer Aven gives a plain page that says to update.

5. **Recovery**, `src/main/library/recover.ts`:
   1. Offer the newest safety copy that opens, passes `quick_check` and has notes, with its day and number of notes; the older ones behind "Another copy".
   2. Rename `library.db`, `-wal` and `-shm` to `damaged-<time>.db…`. Never delete them.
   3. Copy the chosen one to `library.db` and open it.
   4. Fetch what the copy does not have. Open the damaged file read-only, take the ids with `SELECT id FROM notes INDEXED BY sqlite_autoindex_notes_1`, then read each row by itself inside `try`. Tried: with 60 KB of the middle wiped out, 293 of 301 notes could be read this way. A note missing in the copy is added; a newer one is saved over the older with a version kept. The same for `notebooks`, `spaces`, `note_tags`, `tasks`, `comments`, `files`, `settings`.
   5. Say it in numbers: "409 notes from the copy of 21 December, 3 newer ones saved from the damaged library, 0 lost."

6. **Trash.** `TRASH: Place = { view: 'notes', name: 'Trash', where: { trashed: true } }`, opened from Settings, Library and trash. No "New note" there. A note in it is only read: `editor.setEditable(false, false)` (the second `false` matters: without it an update is sent and the note is saved), title locked, a bar "This note is in the trash" [Restore] in place of the tools. Its menu in the list: Restore. No emptying. After "Move to trash" a toast with **Undo**: `toast` becomes `{ text, action?: { label, run } }`, 6 s, and waits while the pointer is on it.

7. **History**, `src/app/note/History.tsx`, from Note options. Flush first. Left: the versions by day, with time and, for special ones, why. Right: the text, in a second editor made from `noteSchema()` with `editable: false` and none of the keys, pen or saving. "Bring this text back" calls `restoreVersion`, which now also brings the title back, and then `useOpenNote` gets `reopen()`, which reads the note again through `openDoc`. With a line "1,240 words, 310 fewer than now".

8. **Safety copies** in Settings: the list, "Copy now", "Open folder", and "Look inside": the copy is copied to `userData/Look/`, opened there with `new Library()`, its notes listed with a search field and read like in History. "Bring this note back": under its own id if that is gone, else as a new note "… (copy of 21 December)". The look folder is removed when the dialog closes and at every start.

9. **No empty notes.** When a note made in this visit is left with no title, words, picture or tag, it goes to the trash without a toast. Notes from before are left alone.

## Tests

- `test/safety.test.ts`: recovery from a file with a wiped middle, from a file that is no database, from one missing `-wal`; nothing deleted; numbers right; a copy from an older version opens; `why` for each code.
- `test/app/safety.mjs`: saves fail while a second connection holds `BEGIN EXCLUSIVE`; the bar shows; closing asks (replace `dialog.showMessageBox` through `app.evaluate`); "Close anyway" leaves a rescue file and the next start brings it back as a note. Trash and Restore. History and back, then one more edit is saved. Reading a note in the trash for a while changes nothing.

## Done when

- [ ] No failure is silent: unplug each of disk space, file rights and a healthy file in a test, and read the message.
- [ ] A damaged library gives back everything that was in it, from the file or the copy.
- [ ] Trash, History and Safety copies work with mouse and with keyboard only.
- [ ] Opening Trash, History or a copy changes no note (compare `doc`, `rev`, `updatedAt` of all before and after).

**Not now.** Deleting for ever, thinning versions, comparing two texts side by side.
