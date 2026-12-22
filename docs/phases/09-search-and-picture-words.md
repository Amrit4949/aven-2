# Phase 09: search, and the words in pictures

**Goal.** A slide pasted months ago is found by a word that stands on it, and the answer shows why it was found.

**Read.** `src/shared/search/parse.ts`, `src/main/library/search.ts`, `src/app/search/SearchDialog.tsx`, the `files` table, the find and lit words of phase 05.

**The owner gets.** Found words shown in the results. Saved searches in the sidebar. Every slide readable: search in it, copy text from it. All on this computer.

*Two sessions: steps 1 to 3, then 4 to 7.*

## Steps

1. **Why it was found.** With typed words, `list()` also answers `found` for each note: `snippet(find, 2, char(2), char(3), '…', 14)` for the words of the note, or, if there is no `char(2)` in it, `snippet(find, 3, …)`, shown with a small picture sign. This was tried with English and Hindi. The window splits at the two signs and makes `<mark>`; never HTML from a string. The list and the box both show it. When only "inside words" matched, cut the text around the word with your own function.

2. **The box.** The groups stay. New: a last row "Show all 34 in the list" (Ctrl+Enter); "Save this search" beside it; the last eight searches when the field is empty (kept in `Look`, with "Forget these"). The special words in the footer can be pressed and stand in the field. While typing one, offer what fits: `#` the tags, `in:` the notebooks, `has:` its words.
   Order: title first, then words of the note, then tags and pictures; the weights stand in `list()`.

3. **Saved searches.** Table `searches`: `searches()`, `saveSearch({ id?, name, query })`, `removeSearch(id)`. A section "Searches" in the sidebar with the menus of phase 04; opening one is a place `{ view: 'notes', name, where: { query } }`. The old ones came in with phase 02.

4. **Reading pictures.** Packages, exact: `tesseract.js` 7.0.0, `@tesseract.js-data/eng` 1.0.0, `@tesseract.js-data/hin` 1.0.0. This was tried here: a made-up slide in both languages, no internet, ready in 0.25 s, 1.1 s a picture, 150 MB of memory while it works.
   ```ts
   createWorker(['eng', 'hin'], 1, { langPath, gzip: true, cacheMethod: 'none' })
   ```
   - `scripts/build.mjs` puts the two files of `4.0.0_best_int` (`eng.traineddata.gz`, `hin.traineddata.gz`, 4.4 MB) into one folder `dist/ocr/lang`. In the installer the packages and this folder must lie outside `app.asar`.
   - Of `tesseract.js-core` ship only the files with `-lstm` (the installer grows by about 15 MB instead of 45).
   - `src/main/ocr/reader.ts` runs in a `utilityProcess`, one picture at a time, ended after two minutes without work.

5. **Which pictures, and when.** Migration: `ALTER TABLE files ADD COLUMN readAt INTEGER`, and `UPDATE files SET readAt = createdAt WHERE words <> ''` (the old app's words stay). To read: pictures of notes not in the trash, `readAt IS NULL`, at least 80 px high, the newest first. Read when nobody has touched the computer for 20 s (`powerMonitor.getSystemIdleTime()`) and it is not on battery; the picture just pasted at once. A picture that fails three times gets `readAt` and no words. More than 25 megapixels: make it smaller first with `nativeImage`.
   Clean the words before keeping them: `normalize('NFC')`, lone signs at the start of a line (`¢ * o ०`, which bullets turn into) away, empty lines away. Below 40 % sure: keep nothing.
   When words come in, make `find` new for the notes that hold the picture. Their `rev` and `updatedAt` stay.

6. **Copy text from a picture.** In the picture's menu and in the large view: "Copy text". Not read yet: read it now, with a small wheel. The words also go into a box where they can be looked at and corrected; corrected words are kept.

7. **Settings, Writing**: "Read the words in pictures", on; under it "On this computer. Nothing is sent." and how many are read and how many wait. The setting is `pictures` `{ read }`; add it to `docs/architecture.md`.

## Tests

`test/search.test.ts`: `found` for a title, a word in the middle of a long note, Hindi, a word in a picture, a quote sign in the typed words. A picture test with two slides made in the test itself (HTML, then a screenshot), each word looked for, internet cut off. App: paste a slide, wait, search a word on it, copy its text.

## Done when

- [ ] A search over 2,000 notes with 1,000 read pictures answers in under 60 ms.
- [ ] Typing in a note while 50 pictures are being read feels no different: no letter later than 50 ms.
- [ ] `test/app/quiet.mjs` stays green with a picture being read: nothing is asked of the internet.
- [ ] The reader works in the installed app on Windows, not only from the project folder.

**Not now.** Handwriting, words in PDFs (they are found by name), search by meaning.
