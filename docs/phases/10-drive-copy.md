# Phase 10: the copy in Drive

**Goal.** If the laptop is lost tonight, the notes are in Drive: readable by anyone without Aven, and exact enough to bring everything back.

**Read.** `docs/decisions.md` (4, 12), `docs/note-format.md`, the `outbox` in `src/main/library/`, `src/shared/doc/read.ts`, `mockups/main.tsx` (`Drive`).

**The owner gets.** One switch in Settings. A folder "Aven Library" in their Drive with their notebooks as folders and each note as a file with its pictures. "Bring back" on a new computer.

**The rule.** Aven writes; Drive for Desktop uploads. Aven never signs in to anything, and never lets the folder change a note here by itself. The old folder "Aven Notes" is never touched.

*Two sessions: steps 1 to 5, then 6 to 9.*

## The folder

```
Aven Library/
  Read me first.txt                 what this is, that changes made here are not read, how to bring it back
  Polity/Money Bill.md              pictures as ![…](../_aven/files/<id>.png)
  _aven/about.json                  { app, format: 1, libraryId, computer, writtenAt }
  _aven/notes/<id>.json             the exact note: every column, tags, comments
  _aven/places.json                 spaces, notebooks, tags, tasks, searches, settings (never `drive`, `ai`)
  _aven/files/<id>.<ext>            pictures, recordings, documents
  _aven/library-copy.db             once a week, the newest checked safety copy: with it the history comes back too
  _aven/trash/…                     what was renamed away, trashed, or changed here by others
```

## Steps

1. **Markdown writer**, `src/shared/markdown/write.ts`: `writeMarkdown(doc, { file, note })`. A `Record` from every mark and block name to its writer, so a kind without one does not compile. What Markdown cannot say is written as readable words or plain HTML: underline `<u>`, small and raised letters `<sub>` `<sup>`, highlight `==…==`, a hidden answer as `<details>`, merged cells as an HTML table, a drawing as its SVG picture. A head with title, notebook, tags, dates. Words must never be lost: a test compares `letters()` of the note and of the file for the fixtures and 2,000 random notes.

2. **Names**, `src/main/drive/names.ts`. From the title, else the first line, else "Untitled 22 Dec 2026". Replace `< > : " / \ | ? *` and control signs with a space; no dot or space at the end; not `CON PRN AUX NUL COM1…9 LPT1…9`; at most 80 signs, cut between whole letters (`Intl.Segmenter`, Hindi signs belong together). Two of one name, also when only capitals differ: " (2)". The whole path under 240.

3. **What was written.** Migration: `CREATE TABLE copied (kind TEXT, id TEXT, path TEXT NOT NULL, hash TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, id))`. So a name stays the same, and Aven knows its own files.

4. **The writer**, `src/main/drive/copy.ts`, driven by `outbox`. 20 s after the last change, and every 5 minutes while there is work; one file after another, with room for the window between them.
   - Write `name.part-aven` beside the target, `fsync`, rename over it. `EBUSY`, `EPERM`, `EACCES`: again after 1, 5, 30 s, then at the next round.
   - Order: files, the exact note, the `.md`, then `places.json`. The `outbox` row goes only when all are written, and only if no newer row came meanwhile (`at`).
   - **Before overwriting or moving a file, compare its hash with `copied`.** Changed by someone else: move it to `_aven/trash/<day>/` first, and say so once in Settings. A changed file is never lost and never read.
   - Renamed or moved note: write the new file, then move the old to the trash there. A note in Aven's trash: its files move to the trash there. Nothing is ever deleted.

5. **When the folder is not there** (Drive not running, drive letter gone): wait, look again every minute, and show "Waiting for the folder". Never make the folder new by itself, or everything would be written to a wrong place. Full disk: stop, say it, try again each hour.

6. **Choosing.** Settings, Drive copy, switch on: the dialog of the system for a folder; offers `G:\My Drive` and its like if it finds one; makes "Aven Library" in it. If that is there already: same `libraryId`, go on; another one, "This folder holds the library of another computer", then "Bring it in" or "Choose another place". A folder that is not in Drive is fine too, a USB stick for example; say then that it stays on this computer.

7. **What it says.** "Everything is copied. 412 notes, 96 pictures, last at 14:05" / "7 notes to go" / "Waiting for the folder since 09:12" / what went wrong and what to do. More than a day behind: a quiet line in the sidebar. "Open folder". "Write everything again" compares by hash and writes only what differs.
   Say plainly that Aven cannot see whether Drive has uploaded; its own sign beside the clock shows that.

8. **Bring back.** On a new, empty Aven, at the first start: "Do you have a copy in Drive?" And in Settings, "Bring back from a copy".
   - With `library-copy.db`: first offer that, checked as in phase 01, then add newer notes from `_aven/notes`.
   - Notes that are not here: added. Same words: left. Different: the one changed last stays, and the other goes into its history with the reason "from the Drive copy". The same for places by name and id. Nothing here is removed.
   - A report like that of phase 02.

9. **Say what is not copied**: older texts between two weekly copies. The AI key never is.

## Tests

`test/drive.test.ts` on a plain folder in scratch: names (Hindi, 200 letters, `CON`, `a.`, two that differ in capitals); every step of the writer broken off at each write (throw in the middle, start again, compare); a file changed from outside; the folder gone and back; a note renamed twice before the writer ran. **There and back:** library, folder, new library: every note equal in `doc`, tags, times, comments; its folds too, which are in the settings (`folds`, by the id of the note). App: switch on, write, look into the folder, switch off.

## On the owner's computer

The first time this meets the real Drive. Ask them to: switch it on, wait for "Everything is copied", open the folder on the phone or in the browser and read one note with a picture. Then rename a note and look again.

## Done when

- [ ] There and back gives the same library, also with the real one (compare in numbers).
- [ ] Killing Aven at any moment leaves no half file under a real name.
- [ ] Typing feels the same while 2,000 notes are written for the first time.
- [ ] The old folder "Aven Notes" has not changed by one byte.

**Not now.** Two computers that both change notes (see `decisions.md`, Q2): each needs its own library first, then a way to join them. Do not build a half of it here.
