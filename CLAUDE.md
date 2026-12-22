# Aven

A note app for one person who studies for the UPSC examination, on Windows. Electron, React, TypeScript, TipTap (ProseMirror), SQLite. It will hold the only good copy of notes that took years to write, so nothing here is worth more than the notes. It is being rebuilt phase by phase; the old Aven stays on the owner's computer, untouched, until this one is better.

## How to work

1. `npm run where` shows what is not in `main` yet (see "Branches"). A fresh copy also needs `npm ci`, then `node node_modules/electron/install.js`. Read `docs/progress.md`: what is done, what is next, what was left open.
2. Read the phase you were asked for in `docs/phases/`. It names every other file you need. Read those and no more.
3. Make a task list from its steps and do them in order. After each step run the checks named there and commit (`phase 04: move notes by dragging`).
4. When the steps are done: `npm run check`, then start the app and go through the phase's "Done when" by hand, in all three themes and in a window 683 px wide. Take pictures of what is new and look at them with the ten questions of `docs/design.md`. Once phase 00 has made the Windows job, put `[windows]` into the message of your last commit, push, and wait until it is green (`gh run watch`). Its report and pictures come on the branch `windows-results`.
5. Write the entry in `docs/progress.md`: what works now, what you decided, what is still open, and which checks you ran with their real results. Commit and push.

One phase, one session (two where the phase says so). If something outside the phase needs mending, write it in `docs/progress.md` and leave it.

**When stuck.** If the same check fails after two honest tries, stop. Write in `docs/progress.md` what you tried and what you saw, and say that this step should go to a stronger model. Never weaken or skip a check, and never hide an error, to get past it. If the phase text and the code disagree, or two rules clash, choose what is safest for the notes and write down which you chose.

## Branches

Every session starts from `main`, and `main` holds only what was checked.

- **First,** `npm run where`. If your own phase has begun on a branch, merge that branch into yours and go on with it. If an earlier phase is there, it was never checked: stop and tell the owner.
- **While you build,** stay on one branch: the one your session was given, else `phase-04`. Commit after each step, and push the branch before you stop, also when the phase is not finished. That is part of every phase; no need to ask.
- **Leave `main` alone.** The reviewer brings a checked phase there (`docs/review.md`).

## Never

**Notes and data**

- Never open a real library or a real old Aven folder. Tests and trials set `AVEN_PROFILE` to a scratch folder; `test/app/app.mjs` does it for you.
- Never remove a row of `notes`, `versions` or `legacy`, and never remove a file of the library. "Delete" sets a mark (`trashedAt`, `deletedAt`).
- Opening, reading, searching, folding, printing or exporting a note never changes it, its time, or any other note.
- Every write goes through a method of `Library` (`src/main/library/`), in one `tx`, and calls `this.changed(...)` so the Drive copy hears of it.
- A new shape of the database is one more entry at the end of `MIGRATIONS`. A past entry is never edited. Test the step with a library made by the version before.
- The window never touches a file, the database or the network. It calls a name in `src/shared/api.ts`; the main process checks the name.
- Aven asks the internet for nothing by itself. Only something the person pressed, whose words say so, may. `test/app/quiet.mjs` stays green.
- Keys and passwords live only in `secrets` (phase 11): never in the library, the window, a log, an export or the Drive copy.
- No real note, name, e-mail address or personal path in this project. Test text is made up (`test/fixtures/study.ts`).

**Writing**

- A writing command exists once, in `src/editor/commands/registry.ts`, with `can`, `run`, and `on` if it can be lit. Buttons, menus, keys and the shortcuts page are made from it. Its check is in `test/app/keys.mjs`.
- One press is one undo step, and one undo brings back exactly what was there.
- No key with Ctrl+Alt: on Indian keyboards that types ₹ and Hindi signs. No single-letter keys.
- Hindi is written with an input method. Do nothing while `event.isComposing`, and give new blocks their ids before the first key (`withIds`).
- Never `innerHTML` or `dangerouslySetInnerHTML`.
- The editor's `options` object (`src/app/note/editor.ts`) is made once, outside React.

**Look and words**

- Colours, sizes, radii, shadows and times come from `src/app/styles/tokens.css`. No literal values.
- Icons come from `src/app/ui/icons.ts`, drawn by us on the 24 grid with one 1.75 line. No emoji as icons, no icon packs.
- Every button does something. One that cannot act now is greyed and says why in its tip.
- Plain words in sentence case. No other product's name, colour, picture or special term, anywhere.
- Every icon button has a label and a tip with its key. Escape closes only what is on top. The words stay chosen while a menu is open.

**Code**

- Strict types, no `any`. A file stays under 500 lines (the linter checks). Comments say why, not what.
- A new package only if the phase names it, at an exact version.

## Commands

| | |
| --- | --- |
| `npm run where` | what is on GitHub and not in `main` yet |
| `npm run dev` | the app on `dev-profile/`, reloading as you save |
| `npm run fixtures` | fills `dev-profile/` with the made-up study notes |
| `npm test`, `npm run types`, `npm run lint` | quick checks, run them often |
| `npm run test:app` | builds, then uses the real app; on Linux `scripts/app-test.sh npm run test:app` |
| `npm run check` | types, lint, quick tests and app tests; on Linux `scripts/app-test.sh npm run check` |
| `npm run mockups` | screens that are drawn but not connected yet |
| `npm run installer` | `installer/Aven-Setup-<version>.exe` |

## Where things are

| | |
| --- | --- |
| `docs/architecture.md` | the map of the code, the tables, and recipes: a new call, command, setting, table column |
| `docs/note-format.md` | what a note can hold |
| `docs/design.md`, `docs/screens.md` | how it looks, and what every control does |
| `docs/demand.md`, `docs/decisions.md` | what the owner asked for, and what was decided |
| `docs/old-aven.md` | the old app's data (phases 2 and 3) |
| `docs/traps.md` | mistakes already made once |
| `docs/review.md` | how a finished phase is checked |
| `reference/` | tried parts to start from; not shipped |
