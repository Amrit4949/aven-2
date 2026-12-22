# Progress

Newest first. One entry per session: what works now, what was decided, what is open, and the real results of the checks.

## Next

Phase 01, safety (`docs/phases/01-safety.md`). Phase 00 was reviewed and holds.

## Open points

- `npm ci` reports 10 weaknesses (5 moderate, 5 high). All are in the tools that make the installer (`electron-builder` and what it brings: `tar`, `plist`, `minimatch`, `semver`); see the review below. A newer `electron-builder` is for phase 14.
- **One app test got stuck once, cause not found.** Run 51033859149 (the first on `main`, Linux) was red in `keys.mjs`: the click on Settings, Shortcuts waited 5 s "to be stable". The same commit was green on `phase-00`. Playwright reported no movement, so it looks as if the window drew no frame in that time. Not seen again here: six whole runs of the app tests on one processor each, and 165 starts with this one click, three windows at once, on the styles before and after the review. If it comes again: note `document.visibilityState`, whether the window is visible, and whether `requestAnimationFrame` still answers. Do not hide it with a longer wait or a second try.
- Home at 480 px and app size 150 % is cut off and gets a sideways scroll bar. At 683 and 100 % it is good. For phase 08.
- Not built yet, though the plan speaks of it: printing, finding inside a note, comments, the drawing box, the Drive copy, the AI helper, recording, words in pictures.
- `Details` is set to `persist: true`, so opening a hidden answer changes the note, and so does folding a heading. Phase 05 puts that right.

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
