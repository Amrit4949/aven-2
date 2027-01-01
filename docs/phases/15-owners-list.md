# Phase 15: the owner's list

**Goal.** The nine things the owner asked for on 1 January 2027, each working as well as the rest of Aven, and no old note changed by any of them.

**The owner asked** (1 January 2027), points 1 to 9 in their order:

1. "Table of Contents: background colour and text colour can be picked; sections as numbers, bullets, or toggles."
2. "Long notes: larger default text and more room between blocks."
3. "Inline video: videos attached to notes play in place, speed up to 2×, on desktop drag either edge to resize."
4. "The link attached to a heading is not showing as a link when the mouse hovers over it (no hover indication / not behaving like a clickable link)."
5. "Heading anchor links: every Large/Medium/Small Heading has its own link; paste it in any note's text; clicking smoothly opens the target note and places that heading at the top of the screen, even in the middle or bottom of the note."
6. "Scrollable tables: the page stays as it is, the table independently scrollable, content as large as wanted without disturbing the page layout."
7. "Letter spacing control."
8. "Per-cell table fill: fill colour into a single cell, not just a whole row or column."
9. "Preserve formatting on paste: copying any notes from any notebook, bold and highlight come through exactly in the destination."

And, as always: "BUT THE UPDATE WILL BE SUCH THAT ANY PREVIOUS DATA WILL NOT BE CHANGED."

**Read.** `docs/decisions.md` (6, 8, 9, and the new 18 to 20), `docs/demand.md` (D6 and F1 to F9), `docs/note-format.md`, `docs/screens.md` (the note, tables, pictures, recordings, links), `docs/design.md`, `docs/old-aven.md` ("The Markdown"). For the steps: `src/editor/schema/index.ts` and `nodes.ts`, `src/editor/plugins/noteLinks.ts`, `paste.ts`, `copyOut.ts`, `folding.ts`, `fitTable.ts`, `recordingView.ts`, `src/shared/paste/` (`plain.ts`, `html.ts`, `colour.ts`), `src/app/note/` (`LinkBox.tsx`, `TableMenu.tsx`, `EditMenu.tsx`, `Outline.tsx`, `useArrive.ts`, `intoSight.ts`, `copyLink.ts`, `TopBar.tsx`), `src/app/settings/WritingGroup.tsx`, `src/app/state/writing.ts`, `src/app/styles/note.css`, `src/main/window.ts`, `src/editor/pen/inkMark.ts`, `src/shared/markdown/write.ts`, `src/shared/agent/survives.ts`, `src/main/files/serve.ts`, `src/shared/files.ts`.

**The owner gets.** Web links that look and act like links, and headings that each have a link of their own. Copy and paste that keeps bold and highlights. A colour for one cell, tables that may be wider than the page, a contents list, letter spacing, a roomier look for new notes, and videos that play in the note.

**In Aven's own way.** These are common ideas in note apps. Each is built in Aven's own look and words (`docs/design.md`); nothing may look like another app or carry its name or its terms. A new look is a setting, and its "as before" is what every old note keeps.

*Three sessions: steps 1 to 5, then 6 and 7, then 8 and 9. One review after the third.*

## Steps

### Session 1

1. **Web links act as links** (point 4). The cause, read in the code: a web address in a note (the `link` mark, `openOnClick: false`) has colour and a line under it, but no hand, no tip and no press. Nothing opens it; the link box (`Ctrl+Shift+L`) offers only Change and Remove. So a link put on a heading does nothing, nor does one anywhere else. A link to a note (the chip) already has all of it.
   - **First a test that is red today:** over a link in a heading, the pointer is the text pointer; a press opens nothing. The same in a paragraph, a list, a cell, a callout, a quote, and the question and answer of a hidden answer.
   - Over a web link: the hand, and a tip with where it goes ("Open example.org/page in the browser"; a long address shortened in the middle). The tip lives beside the note and never enters it, its copy or its Markdown.
   - A press opens it in the browser through the rule the window already has (`window.ts`: only http, https and mailto go out). `Ctrl`, `Shift` or a drag choose words as before, and the caret goes in by the arrows, so the words of a link are still easy to change. With the pen on, nothing opens. In the trash too, a press opens it.
   - The link box gets "Open". Right press on a link: "Open link" and "Copy address" above the usual Cut, Copy, Paste.
   - An address that is not http, https or mailto is never opened; its tip says "This address cannot be opened".

2. **Copy and paste keep the looks** (point 9). "Exactly" in all three directions. **First find where each one is lost,** with a test for each way that is red where it is lost today, and write what was found in `docs/progress.md`. Only then mend.
   - **From a note to a note,** in the same notebook or another: part of a line; whole paragraphs; a whole note (`Ctrl+A`, `Ctrl+C`). From and into a heading, a list, a cell, a callout, a quote, and a hidden answer. Every mark of `docs/note-format.md` comes through as it was: bold, italic, underline with its colour, struck, each of the five highlight colours, "Key term" (bold and highlight together), letter colours and sizes, small letters above and below, code, links. Pasted into words that have a look of their own (a heading, bold words), the pasted words keep theirs.
   - **Into Aven from elsewhere:** bold and highlights come (a highlight takes the nearest of the five colours), also from the old Aven, which the owner still uses.
     - A gap found in the code: the old Aven keeps its notes as Markdown (`docs/old-aven.md`: `**bold**`, `==yellow==`, `=={green}green==`). Pasted text without HTML is read as Markdown only when two of its signs are seen (`isMarkdown`, `src/shared/paste/plain.ts`), and `==` is no sign at all. So a piece with only bold or a highlight keeps its stars and equals signs. Text with the old Aven's signs for looks around words (`**…**`, `==…==`, `=={colour}…==`, `^^…^^`) is to be read by the old reader (`readBody`), even one line; other text stays as typed. Whether the old Aven's copy comes as such text or as HTML is tried on the owner's computer (`docs/week.md`); both ways are mended here.
     - HTML: bold by `<b>`, `<strong>` or a weight of 600 or more, never by a `<b>` that says `font-weight: normal` (a kind of copy puts one around everything); a highlight by `<mark>` or a coloured ground. Made-up samples of each in `test/fixtures/`, among them HTML shaped as the old Aven's window gives it (its looks written as styles by the browser).
   - **Out of Aven** (into Word, a Google document, an e-mail, the old Aven): bold as `<b>` and `font-weight: 700`, highlights as `background-color` on the words, as `copyOut.ts` means to. Check what lies on the clipboard; those apps are only tried on the owner's computer (in `docs/week.md`).

3. **One cell's colour** (point 8). Cells already keep a colour (`fill`), but it is offered only for a whole row or column (`TableMenu.tsx`). Now also "Cell colour" for the cell at the caret, or all the chosen cells: in the right-press menu in a table, and by the menu key. The seven colours and "No colour", one undo step. The row and column menus stay as they are.

4. **Letter spacing** (point 7). A setting of the note, beside its text size: "Letter spacing", with − and + and "Usual" (0, then 0.02, 0.04, 0.06 and 0.08 of the letter size). Kept in `notes.page` as `spacing` (hundredths of an em); a note without it is usual, so no old note changes. Settings, Writing: "Usual letter spacing" for new notes, with "Notes there already keep theirs".
   - Words, headings, lists, cells, callouts and hidden answers; code keeps its own.
   - **Hindi stays joined.** Spacing between Devanagari letters breaks the line along their top, so runs of Devanagari keep usual spacing (for instance a decoration round each run, which also holds the 50 ms rule). Pictures with Hindi, spacing off and on, show no difference in it.
   - Print and PDF use it. Pen marks stay on their words, as after a change of font.

5. **Larger letters and more room for new notes** (point 2).
   - A new note starts at 17 px, not 16, unless the owner has chosen a usual size. Today a new note takes its look from the setting `writing` (`writingPage()`), which holds a size only once the owner chose one; a note without a size is drawn at 16. So `writingPage()` is to write 17, and "More" below, into each new note where the setting says nothing, while a note without a size stays at 16 and one without a room stays usual.
   - "Room between blocks", a setting of the note beside letter spacing: "Usual" (as now) or "More" (paragraphs, lists, headings, tables and pictures further apart; the lines themselves as they are). Kept in `notes.page` as `room`; a note without it is usual. New notes get "More"; Settings, Writing has the usual for new notes.
   - **Every old note looks exactly as it did** until the owner changes it. A picture of old notes before and after this step shows no difference.

### Session 2

6. **A link to every heading** (point 5).
   - **Copy:** "Copy link to this heading". It stands in the heading's right-press menu, by the menu key in a heading, and on each row of the Outline (in the note's ⋯). A small link button also shows at the end of a heading line while the pointer is over it, as the fold arrow shows at its start. The clipboard holds a link to the note with `anchor` set to the heading's `bid` (`copyLink.ts` does the same for a whole note), and as plain words "Note › Heading".
   - **Paste** into any note, this one too, and it is a link chip: "Note › Heading", with the words both have today, as a link to a note already shows its note's name of today.
   - **Press:** the note opens as a link's note opens, and the heading comes **to the top** of the note's pane, just below its bars, by a short smooth scroll (at once where Windows asks for less motion). `intoSight` today leaves a heading where it is when it is in sight: this press always brings it to the top. A heading at the end of a note can reach the top too, because room is made under the last block while arriving. That room is only a look, never part of the note. Folds that hide the heading open, and so does its own (`showHere`). Back returns to where the press was made. In the same note, only the scroll.
   - **It follows the heading** by its `bid`: renamed, moved, folded or in another notebook, it still works. A heading that is gone: the chip is grey, its tip says so, and a press opens the note at its top. Old links that name a heading by its words go on working (`headingAt`).
   - **Everywhere else:** "Linked from" shows it as a link to the note. In Markdown (Drive copy, export), it is a link to the other note's file with `#` and the heading's words, as Markdown readers make them. AI apps already read and write the anchor (`data-anchor`, `src/shared/agent/`); a test holds it for a heading's `bid`.
   - With no real note at hand, the builder tries a long made-up note: headings in its middle and at its very end, under folds, in Hindi.

7. **Contents** (point 1). Insert, "Contents": a block that lists the note's headings and stays up to date as they change. Its lines are made from the headings each time and never kept in the note: the block keeps only how it looks.
   - **Look,** from its ⋯ and right press: numbers (1, 1.1, 1.1.1), bullets, or folds (each Large heading's line folds away the lines under it; as with hidden answers, whether it is open is not kept). "Down to": Large, Medium or Small headings. A ground from the seven cell colours or none, and letters in one of the six letter colours or the usual. All colours are names, so each theme draws them well.
   - **A press on a line** goes to that heading as in step 6. With the block chosen, the menu key opens a list of its lines, so keys reach them too. With no headings, it says in grey that the headings will be listed here.
   - Only headings at the top of the note are listed, the ones that can fold. The list's words are not the note's words: not searched, not counted, not read to the helper twice.
   - Printed and in PDF: as shown, all lines open. In Markdown: a list of the headings. To AI apps: "a contents list", which they may move or take out but not write over.
   - Pen strokes are never tied to its lines; a stroke over it goes to the nearest word outside it, as over a divider. Working out the list must keep typing within the 50 ms rule: only a change of headings makes it again.

### Session 3

8. **Tables wider than the page** (point 6). Today a table always fits the page (D6): its columns are weights and its width a share of the page, at most all of it (`fitTable.ts`). Now the page still never gets wider, but a table may: it then scrolls sideways in its own frame, and the page stays as it is.
   - **Made wider** by dragging its right edge past the page's edge, or by "Let it be wider than the page" in the table's menu (each column as wide as its words want, at most 40 em). A column added to a wider table makes it wider, while one added to a table that fits still shares the page. "Fit to the page" brings it back. One drag or one command is one undo step.
   - **Kept** as a new `wide: true` on the table, whose `width` (its share of the page, in percent) may then be more than 100, at most 500. A table without `wide` is held to the page as today, so every old table is drawn exactly as now, whatever its `width` says.
   - **The frame:** a thin scroll bar under the table, only when it is wider, and a soft shade at the edge where more lies. `Shift`+wheel and a sideways swipe scroll it; the wheel alone scrolls the page, never caught by the table. The caret moving into a cell out of sight, a find, and arriving from a search bring that cell into the frame's sight. The grips and "+" stay reachable at any scroll.
   - **Pen marks** on words in it move with the words. The frame must not cut off marks that reach above its first row or below its last, and a stroke never lands on words hidden by the frame.
   - **Print and PDF** fit a wider table to the paper, as tables are fitted now, so nothing is cut off. Markdown and the agent's read are as before. Tables of hidden answers are not touched. At 683 px the page never scrolls sideways.

9. **Videos in a note** (point 3). A video file plays in its note. A video on the web stays a link that opens in the browser (decision 19): it would need a foreign page inside the note.
   - **In:** dropped or pasted into a note, or by Insert, "Video". The kinds the window can play (mp4, webm, mov where it plays); another kind becomes a file chip as now. Up to 200 MB (`MAX_FILE`); a bigger one is not taken, and Aven says so with its size.
   - **The player:** its first picture, play and pause, the line to jump on, the time, the speed (1, 1.25, 1.5, 2), sound, and full screen. One thing plays at a time, recordings included, and playing never changes the note (`recordingView.ts`). Its width is a share of the page like a picture's: drag **either edge** to make it narrower or wider, one undo step. A file that cannot play says so, with "Open", which opens a copy as file chips do.
   - **Served** to the window through the library's own address in parts (`serve.ts`, Range), so it starts at once and jumps. Nothing is asked of the internet.
   - **Everywhere else:** the Drive copy holds the file as it holds other files; Markdown has a link to it, "Video: name". Printed: its first picture with its name and length. Its name is counted among the words of its note, as a recording's is. To AI apps: "a video", with its name and length; they cannot add or play one. An old note's video stays the link it is.

### Each session

- **The note format,** in `docs/note-format.md` with the step: `video` in a line of words (`id`, `name`, `width` in percent); the block `contents` (`bid`, `look`: numbers, bullets, folds; `depth` 1 to 3; `fill`; `ink`); a table's `wide`, with a `width` above 100; `notes.page.spacing` and `notes.page.room`. `readFacts`, the Markdown writer, `survives.ts`, print, export, the Drive copy and bringing back from it all learn each new kind.
- **An Aven 2 from before this phase cannot open a note that holds a video or a contents list.** `docs/week.md` says so: no going back to an older installer.
- **`docs/screens.md` and `docs/week.md`** get what is new, and the owner's list for the week gets a line for each point, among them trying a paste into Word and a Google document.

## Tests

- **Made-up notes only** (`test/fixtures/`): Hindi, headings in the middle and at the end of a long note, folds, tables of many columns, pen marks in a cell, hidden answers. A short made-up video is made in the test (a canvas recorded to webm); no real video.
- **A test red before each mend,** for steps 1 and 2 above all.
- **Paste:** every mark and colour, every way of step 2, the library row by row after it. A whole note pasted into an empty one is the same document but for its ids.
- **Old notes unchanged:** a library made by the version before, opened by this one: every row the same to the byte, and pictures of its notes the same, before and after any look is changed elsewhere.
- **The 50 ms rule** while typing in a note of 5,000 words with a contents block, letter spacing, Hindi and a wide table.
- **`quiet.mjs`** stays green; the press walk (`controls.mjs`) reaches every new button and menu line.
- **Real notes,** run by the owner's session after each session: all thirteen real tests, and a new `realHeadings.mjs`, numbers only: on a copy of the owner's notes, every heading's link is copied, pasted into a scratch note and pressed; each arrives at the right note with its heading at the top (within 4 px), and no note's row changes. `realPaste.mjs` also counts, per note, the marks of each kind and colour before and after a whole note is pasted.

## Done when

- [ ] A link in a heading, or anywhere in a note, shows the hand and where it goes, and a press opens it in the browser.
- [ ] Bold, highlights and every other look come through a copy and paste between any two notes exactly; from the old Aven and other apps bold and highlights come; out of Aven they reach the other app.
- [ ] One cell, or the chosen cells, can be given a colour and have it taken away.
- [ ] Letter spacing can be set for a note and for new notes, and Hindi stays joined.
- [ ] New notes start with larger letters and more room; old notes look exactly as they did.
- [ ] Every heading's link can be copied and pasted into any note. A press opens that note smoothly with the heading at the top, from the middle or the end of a note too.
- [ ] A contents list shows the headings as numbers, bullets or folds, in the colours chosen, and takes you to each.
- [ ] A table can be wider than the page and scrolls in its own frame, while the page stays still; "Fit to the page" brings it back, and old tables look as they did.
- [ ] A video file plays in its note at up to 2×, and either edge makes it narrower or wider.
- [ ] No old note changed; every real test held.

**Not now.** A web video playing inside the note. Videos over 200 MB, or kept outside the library. A table that scrolls up and down inside itself (the page does that, and a second scroll would catch the wheel). Typing `#` after a note in `[[` to link a heading without going there. Letter spacing for chosen words only.
