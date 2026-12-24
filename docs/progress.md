# Progress

Newest first. One entry per session: what works now, what was decided, what is open, and the real results of the checks.

## Next

Phase 01 is built (branch `phase-01`) and not yet checked. **Review phase 01 with `docs/review.md`.**

## Open points

- `npm ci` reports 10 weaknesses (5 moderate, 5 high). All are in the tools that make the installer (`electron-builder` and what it brings: `tar`, `plist`, `minimatch`, `semver`); see the review below. A newer `electron-builder` is for phase 14.
- **One app test got stuck once, cause not found.** Since phase 01 a timed-out step prints why (`test/app/why.mjs`). Run 51033859149 (the first on `main`, Linux) was red in `keys.mjs`: the click on Settings, Shortcuts waited 5 s "to be stable". The same commit was green on `phase-00`. Playwright reported no movement, so it looks as if the window drew no frame in that time. Not seen again here: six whole runs of the app tests on one processor each, and 165 starts with this one click, three windows at once, on the styles before and after the review. If it comes again: note `document.visibilityState`, whether the window is visible, and whether `requestAnimationFrame` still answers. Do not hide it with a longer wait or a second try.
- Home at 480 px and app size 150 % is cut off and gets a sideways scroll bar. At 683 and 100 % it is good. For phase 08.
- Not built yet, though the plan speaks of it: printing, finding inside a note, comments, the drawing box, the Drive copy, the AI helper, recording, words in pictures.
- `Details` is set to `persist: true`, so opening a hidden answer changes the note, and so does folding a heading. Phase 05 puts that right.

## Phase 01: a library that looks after itself (24 December 2026)

**Works now.**

- When words cannot be saved (disk full, file held or not writable), a bar says why and what to do, and goes when a save works. Every other failed action is said too.
- Closing with unsaved words asks first. They are kept in `Library/rescue/` and come back as a note "… (rescued)".
- A damaged, emptied or missing library is never opened as an empty one. A page offers the safety copy, fetches what is newer from the damaged file, and says it in numbers. The damaged file is renamed and kept.
- Settings, Library and trash: the trash (read only, Restore), safety copies (Copy now, look inside, bring a note back), the folder. History of a note, from Note options. "Move to trash" has Undo.
- A new note left empty goes to the trash by itself.
- A timed-out app test step prints: window visible, `visibilityState`, frames in a second, time since start, load. No longer wait, no second try.

**Faults found in what was there, mended, each with a check.**

- A save that failed could be tried again after a newer one, and put the older words on top.
- On a full disk the real error was hidden by a second one ("no transaction is active").
- On a full disk the window could close without saving: writing the window's place failed first. (New code made this visible.)
- A tag on a new note with no words yet failed.
- The daily copy's failure was sent where nothing listened.

**Decided, where the phase text left room or was not safe.**

- The recover page comes only on a sign of damage. A held file, a full disk or another error gives "Aven cannot open its library just now" with "Try again": mending would move a healthy file aside.
- Damage also means: no `library.db` or an empty one, or not one note where a safety copy has notes (rows are never removed). The last one catches a lost `-wal`.
- A wipe can hit the file's list of tables, and then SQLite reads nothing. The safety copy's list is lent to a duplicate of the damaged file (`recover.ts`). The damaged file is only read.
- Two calls beyond the list: `copy.close`, `trashIfEmpty`. `library.state` also says how many notes came back from rescue.
- `busy_timeout` is 1 s, not 4: the whole app stands still while it waits, and closing gives 4 s.
- "Made in this visit" means while the new note is still open for the first time (or Back to it).
- "Copy now" on a day whose copy has more notes keeps that one too, as `kept-<time>.db`.
- A full Quick note or Scratch pad that cannot be written is kept aside like a note.
- Steps 4 and 5 are one commit. Trash, history, copies and empty notes are tested in `test/app/trash.mjs`.
- `mailto` is no longer registered with the link finder; it knows it. A second editor complained.

**Checks, with their real results.**

- Linux: `npm run check` and format good. 93 quick tests and 1 skipped (needs `REAL_NOTES`). App tests all good.
- Windows, run 51519450743 (commit 9736ef5): linux, windows and report green. 93 and 1 skipped, the five app parts all good with no time-out (safety 46 checks, trash 67), installer made, installed app good.
- "Done when": no failure silent (held file real; full disk and write rights made by answering with SQLite's numbers inside the app; damaged file real). A damaged library gives back every note (quick tests and app). Trash, History, copies with pointer and keys alone. `doc`, `rev`, `updatedAt` of all notes the same after looking at trash, history and a copy.
- Pictures looked at: the new screens in White, Paper and Dark at 1360 and 683, the recover page also at 480, the dialogs at 480 x 400 and 150 %. Two faults seen and mended (grey word on a red button; a button out of reach).
- 2,000 notes, 79 MB, Linux: safety copy 0.33 s, open after a clean close 1 ms, after a stop 0.2 s, look inside a copy 0.12 s, mending 0.3 s.

**Not proven.**

- Nothing on the owner's computer. No truly full disk, no real power cut (the file is damaged by hand).
- "Open folder" was never pressed for real.
- The other new failures on Windows were simulated the same way as on Linux; a folder without write rights was not tried there.
- Typing Hindi with a Windows input method; screens at 125 or 150 per cent.

**Left open.**

- The look through the file after a stop (0.2 s for 79 MB) and a mending stop the main process for longer than the 50 ms rule. Moving them to a `utilityProcess` can come later.
- Mending does not tell the Drive copy about rows that are not notes, places, tasks or settings (phase 10).
- "Look inside" lists the newest 1,000; search finds the others. Escape there closes the dialog, the arrow goes back.
- The right-button menu is only on rows in the trash (phase 04 gives the others theirs).
- Opening a hidden answer or folding a heading still changes the note (phase 05).

## Review of phase 00 (22 December 2026)

**It holds.** Every line of "Done when" was seen in the runs on GitHub, the red one too, except pressing the download itself: a cloud session cannot reach that server, the run only lists the file. No test was weakened: the power-cut test still kills the writer in the middle, and now waits until it has gone. Nothing under `src/` was changed by the phase itself, so the long list of ways to break the app was not gone through again.

**Mended, each with a check.**

- Settings cut off the Dark card at 683 px. Below 600 px, and at larger app sizes, nearly everything in it was cut off (at 480 px and 150 % it had 42 px left). The cards now share the width, and in a narrow window the groups stand on top. `run.mjs` looks at every group at 683, at 480, and at 480 with 150 %; on the old styles 4 of these 6 checks were red.
- `installed.mjs` proved less than it said: with `AVEN_PROFILE` set, the app would not have gone near the old folders anyway. It now uses the true folders. It puts a made-up old Aven there first and compares names, times and contents after installing, starting, installing again and removing. The library in `%APPDATA%\Aven 2` must be unchanged after the program was removed.
- It also reads the icon that Windows shows for the installer and the program, and sees that the standard one would fail.

**Decided.** `installed.mjs` runs only on GitHub's Windows machine, and stops if one of the folders is there already; `AVEN_TRY_INSTALL` is gone. On the owner's computer it would have met the real old Aven.

**The 10 weaknesses.** None is in what the owner gets. The list of packages that go into the built app was compared with the list of `npm audit`: no name is in both, and the installer takes only `dist/` and `package.json`. For Electron 45.8.2 itself, which the owner does get, `npm audit` names none.

**Checks, with their real results.**

- Clean copy before the changes, Linux: `npm run check` and format good, 68 quick tests and 1 skipped.
- After them, run 51032057396: Linux, Windows and report green. Windows: 68 quick tests and 1 skipped, app tests all good, installed app "all good" (15 and 5 things of the old Aven the same after each of the four steps, the 6 things of the library the same after removing).
- Pictures looked at: Settings in three themes at 1360, 683 and 480, and at 150 %; from Windows the desktop, taskbar and icons with Aven's mark.

**Not proven.** Anything on the owner's own computer; the real old Aven (the one here was made up, and has no entry in the Windows list of programs); the "unknown maker" warning; downloading by hand; typing Hindi with a Windows input method; screens at 125 or 150 per cent; removing through Windows Settings (the remover was started with the words Windows uses).

## Phase 00: a home, and checks that run by themselves (22 December 2026)

**Works now.** Every push is checked on Linux (`.github/workflows/check.yml`). A push whose newest commit says `[windows]` is also checked on a Windows machine: quick tests, app tests, the installer, the installed app (`test/app/installed.mjs`) and pictures (`test/app/pictures.mjs`). The log and pictures arrive on the branch `windows-results`; the installer is kept 5 days on the page of the run.

**How the owner gets and starts it.** On GitHub, signed in: the project, "Actions", the newest run with a green tick that was marked `[windows]`, at the bottom "Artifacts", "Aven-Setup". A zip file comes down; unpack it and start `Aven-Setup-0.1.0.exe`. Windows warns that it does not know the maker: "More info", "Run anyway". The app is called Aven 2 and keeps its own folder, apart from the old Aven. After 5 days the file is gone; a new `[windows]` run makes a new one.

**Decided.**

- The Windows machine's screen is set to 1920 x 1080 first, so that a window of 1360 fits.
- The picture step builds the app again, so that a red run still has pictures. In the first run it did not, and waited 3 minutes for an app that was not there.
- The power-cut test started `npx`, which Windows cannot start that way. It now starts Node itself, one process, kills it in the middle of writing as before, and opens the library only after it has gone. What it checks is unchanged.
- `installed.mjs` installs a real program, so outside the Windows job it asks for `AVEN_TRY_INSTALL=1`.
- Actions used: checkout 7, setup-node 7, upload-artifact 7, download-artifact 8. The cloud session could push the workflow file.

**Checks, with their real results.**

- Linux, this session: `npm run check` all good before the work; afterwards types, lint, format and quick tests (68 pass, 1 skipped).
- First Windows run: red (the `npx` test, and the pictures as above). Its log was read from `windows-results`.
- Second: green, 68 quick tests and 1 skipped, app tests good, installer made, installed app "all good": the note was there after a new start and after installing over the first.
- A test broken on purpose: Linux and Windows red, log and all 19 pictures on `windows-results`. Taken back.
- A change to one comment only: Linux, Windows and report green; "Aven-Setup" attached, 112.6 MB.
- Pictures from Windows, looked at: in White, Paper and Dark the three window buttons are on the title bar's ground with nothing under them; Hindi signs are whole. White and Dark at 1360 and 683 show nothing new beyond the Settings fault above.

**Not proven.**

- Nothing was tried on the owner's computer, and the "unknown maker" warning was never seen.
- The test machine had no old Aven, so it shows only that the old folders were not made, not that existing ones stay as they are.
- Downloading the installer by hand was not tried; the run lists it.
- Typing Hindi with a Windows input method, and screens set to 125 or 150 per cent.
- The button "Run workflow" appears only once the file is in `main`.

## A home for the project

Since 22 December 2026 the project lives in a private repository on GitHub, and `main` holds the starter. Added with it: `npm run where`, the rules about branches in `CLAUDE.md`, and the way a checked phase comes into `main` (`docs/review.md`).

Seen from a cloud session: GitHub answers, `gh` works, but the servers that hold the logs and uploads of a run are blocked. That is why phase 00 puts the report of a Windows run on a branch. Not tried yet: whether a cloud session may push a workflow file.

## The starter

What works: notes with title, saving, history kept, trash as a mark, notebooks, spaces, tags, tasks, pinned notes, search with filters in English and Hindi, back and forward, three themes, app size, settings with two groups. Writing: all commands in `registry.ts`, tables that fit the page, folding headings, hidden answers, pen with smart lines, pictures shown and resized. A window from 480 px up. Daily safety copies.

Checks on 22 December 2026, on Linux: types, lint and format clean; 68 quick tests pass and one is skipped (it needs a folder of real old notes in `REAL_NOTES`; with eleven of them, 91 of 91 passed); the app tests all good (95 checks); no address asked for at the start. The installer was made (113 MB) and has not been run on Windows yet.

Tried beside the app, for later phases: reading words in a slide in English and Hindi without internet (09), a recording that is cut off in the middle and still plays (12), an A4 page with Hindi and a table over five pages (13), rescuing notes from a damaged library file (01).
