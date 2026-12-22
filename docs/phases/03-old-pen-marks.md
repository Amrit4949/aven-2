# Phase 03: old pen marks

**Goal.** Underlines, highlights, ticks and rings drawn on old notes stand on the same words. A mark that cannot be placed surely is shown as it was, never put on a wrong word.

**Read.** `docs/old-aven.md` (last two parts), `reference/old-page.css`, `src/editor/pen/importInk.ts`, `src/shared/ink/match.ts`, `src/editor/pen/words.ts`.

**The owner gets.** Their marked question sets, with the marks as real formatting that can no longer slide.

**Why it is hard.** Old strokes are only places on a page. They fit when the page is laid out to the pixel as on the day they were drawn. The old app changed its layout at least twice; a wrong line height moves the marks further off the further down one goes.

## Steps

1. **A hidden page.** `src/old-page/` with its own small HTML file built by Vite and shown in a window with `show: false`, 1600 wide, at scale 1. It holds the sheet of `old-page.css`: title, then the note in an editor made from `noteSchema()`, not editable. Width from the ink record (`width` of the drawing: 760 standard, 794, 1280, 1800, 2800). Wait for `document.fonts.ready` and for every picture (`decode()`); a missing picture gets the size it had (`width`, `height` of its old record). Main sends the document, the look, the title and the strokes; it gets back a document and numbers.

2. **How good is a placing?** For strokes shifted down by `d`: each stroke that `meaningOf` reads as an underline, highlight, strike or ring counts 1, less for one that is off its best height; a free stroke counts by its nearness to a word (1 at 0, 0 at 1.5 em); a stroke that crosses the middle of words without meaning counts 0. The score of a page is the mean.

3. **Which layout?** For each age (`classic`, `clean`, `autumn`): the strokes in groups from top to bottom (a gap of more than 2 em begins a new one); for each group every `d` from −80 to +80 in steps of 2; then the path through the groups with the best sum of scores minus `0.02` for each px that `d` changes from one group to the next (a table with one row per group, best path read back). The start may be off by 8 px. The age with the best path wins.

4. **Sure or not?** Sure: mean at least 0.8, at least 9 in 10 of the smart strokes placed, and 0.08 better than the best placing with any age whose groups are moved by one whole line up or down. That last test matters: in dense text a line above always looks nearly as good. Otherwise not sure. Choose the numbers with step 6 and write them down with the reasons.

5. **Then:**
   - *Sure*: `importInk` with the found shifts, all strokes of a note at once, saved by `Library.bringInk(noteId, doc)`: a version is kept, `updatedAt` stays, `rev` goes up, `legacy('pageInk', noteId)` remembers the result.
   - *Not sure*: the words stay as they are. At the end of the note comes a hidden answer "The old page with its pen marks": pictures of the old page with the strokes on it, cut into pieces of 1,400 px, only those with strokes (`webContents.capturePage`, WebP or PNG through `addFile`). The note is listed under "Worth a look".
   - A note changed here since it was brought in is not touched; it gets the pictures.

6. **Truth to test against.** `test/app/old-ink.mjs` makes its own: take made-up notes (a question set of 30 questions, a note with tables and pictures, one in Hindi), lay them out in one age, draw strokes under, through and round known words and ticks beside others, save them as old records. Then run the import and count: right, wrong, not sure. Do it for all three ages, and for pages with line height and paragraph gaps changed by up to 6 %, which stand for a layout we do not know.

7. **In the app.** Runs by itself after phase 02's import, with its own line in the report: "13 notes: 214 pen lines made real, 96 marks kept on their words. 2 notes shown as pictures." Settings, Import and export: "Place old pen marks again", for a better version of this step one day.

## Done when

- [ ] In the tests: of the notes called sure, at least 98 of 100 strokes on the right word; no stroke lost anywhere; with an unknown layout it says "not sure" rather than being wrong.
- [ ] The strokes themselves are still in `legacy`, unchanged.
- [ ] On the owner's computer: each note with marks looked at by the owner. The numbers, not the notes, go into `docs/progress.md`.

**If it does not work.** The way out is step 5, *not sure*, for every note: nothing is lost, and the owner still sees the old page. Do not spend more than two sessions on a better match.
