# Phase 14: ready to take over

**Goal.** Aven 2 becomes the app the owner opens in the morning. The old one stays where it is, for as long as they like.

**Read.** `docs/review.md`, `docs/progress.md` (all open points), `docs/demand.md`.

## Steps

1. **Every wish once more.** Go through `docs/demand.md` line by line in the installed app on Windows. For each: works, or what is missing. Mend what is small; write the rest down for the owner.

2. **Every control once more.** Go through `docs/screens.md`; press everything, by mouse and by keyboard, in White, Paper and Dark, at 1366, 1093 and 683 px, with Windows at 100, 125 and 150 %.

3. **About**, in Settings: version, where the library is, licences of all packages and letters (made by a script from `node_modules` and the font files, not by hand), "Copy facts for help": versions, sizes, counts, last troubles; no titles, no words.

4. **A week beside the old one.** The owner works in the new Aven; the old stays installed. Before it begins: "Bring in again" for notes written in the old app since phase 02. A short list to tick, in simple words: write a note from a slide; a table; mark a question set with the pen; find something from last month; print; look into the Drive folder on the phone; close the laptop's lid while typing.
   What disturbs them is mended before anything new is built.

5. **The switch**, only at the owner's word: one last "Bring in again"; compare the counts; then the old one is no longer used. Its program may be uninstalled, its folder `%APPDATA%\Aven` stays: say this clearly, because uninstallers of other apps remove such folders.

6. **The name.** If the owner wants it called just "Aven": change `productName` and the window's title. The program folder, the data folder and the `appId` never change. Try the update from "Aven 2" on Windows in `test/app/installed.mjs`: the library is there, one icon, not two.

7. **Version 1.0.0.** How the next versions come: a new installer over the old; `migrate()` makes a copy first. Test it with a library made by the first release: keep that one in `test/fixtures/`.

## Done when

- [ ] A week without a lost word, a frozen window or a return to the old app.
- [ ] All checks green on Windows, and a review by the stronger model with `docs/review.md`.
- [ ] The owner says so.

**After that**, if they are wished for: two computers (Q2), a page of its own for revision with hidden answers, the links map, questions to all notes together.
