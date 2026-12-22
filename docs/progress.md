# Progress

Newest first. One entry per session: what works now, what was decided, what is open, and the real results of the checks.

## Next

Phase 00, `docs/phases/00-home-and-checks.md`.

## Open points

- The app has only run on Linux so far. The first run on Windows is part of phase 00.
- Not built yet, though the plan speaks of it: printing, finding inside a note, comments, the drawing box, the Drive copy, the AI helper, recording, words in pictures.
- `Details` is set to `persist: true`, so opening a hidden answer changes the note, and so does folding a heading. Phase 05 puts that right.

## A home for the project

Since 22 December 2026 the project lives in a private repository on GitHub, and `main` holds the starter. Added with it: `npm run where`, the rules about branches in `CLAUDE.md`, and the way a checked phase comes into `main` (`docs/review.md`).

Seen from a cloud session: GitHub answers, `gh` works, but the servers that hold the logs and uploads of a run are blocked. That is why phase 00 puts the report of a Windows run on a branch. Not tried yet: whether a cloud session may push a workflow file.

## The starter

What works: notes with title, saving, history kept, trash as a mark, notebooks, spaces, tags, tasks, pinned notes, search with filters in English and Hindi, back and forward, three themes, app size, settings with two groups. Writing: all commands in `registry.ts`, tables that fit the page, folding headings, hidden answers, pen with smart lines, pictures shown and resized. A window from 480 px up. Daily safety copies.

Checks on 22 December 2026, on Linux: types, lint and format clean; 68 quick tests pass and one is skipped (it needs a folder of real old notes in `REAL_NOTES`; with eleven of them, 91 of 91 passed); the app tests all good (95 checks); no address asked for at the start. The installer was made (113 MB) and has not been run on Windows yet.

Tried beside the app, for later phases: reading words in a slide in English and Hindi without internet (09), a recording that is cut off in the middle and still plays (12), an A4 page with Hindi and a table over five pages (13), rescuing notes from a damaged library file (01).
