# Phase 13: print, export, import

**Goal.** Notes go onto paper and into other programs, and notes from elsewhere come in, all without losing anything.

**Read.** `src/shared/markdown/write.ts` (phase 10), the cleaning of phase 06 (`paste.ts`), `src/editor/schema/index.ts`, `docs/design.md`.

**The owner gets.** A clean A4 PDF of a note or a whole notebook, with answers shown or hidden. All notes out in one press. Files and web pages in.

*Two sessions: steps 1 to 3, then 4 to 6.*

## Steps

1. **The print page.** `src/print/`, a small page of its own in a hidden window: title, then each note in an editor made from `noteSchema()`, not editable, with `print.css`. Never print the app's own window: what stands in a box that scrolls is cut off after one page.
   A4, margins 18 mm, letters 11 pt (10 to 14), White always, highlights kept. `break-after: avoid` for headings, `break-inside: avoid` for pictures, table rows and drawings; the head of a table again on each page; long web addresses broken. Tried here: A4, Hindi, a table over five pages with its head on each, the outline from the headings.

2. **PDF and paper.** `'print.pdf'(noteIds, options)` with `printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true, generateTaggedPDF: true, generateDocumentOutline: true, … })`, page numbers at the foot. Wait for fonts and for each picture first. `Ctrl+P` opens a dialog with the page as it will be and these choices, remembered: letter size; **answers shown, hidden, or all at the end**; pen marks shown or not; colours or black; a notebook with a list of its notes in front. Then "Save as PDF" or "Print".

3. **Export.** ⋯ of a note, of a notebook, and Settings: PDF, Markdown with pictures (the writer and names of phase 10, into a folder that is chosen), and "Everything": the layout of the Drive copy, so it can be brought back. Existing files are never overwritten: " (2)".

4. **Files in.** Settings, Import and export, or dropped onto the list; into a notebook that is chosen, with a report. All of it passes through the cleaning of phase 06.

   | Kind | Notes |
   | --- | --- |
   | `.md`, folders of them | the reader `readBody`; pictures beside the file; folders become notebooks |
   | `.txt` | UTF-8, else Windows-1252; UTF-16 with a mark; lines mended by `tidy()` if broken |
   | `.html` | as a paste |
   | `.enex` | "Exported notes (.enex)": XML; `note` with `title`, `content` (HTML-like, in CDATA), `created` and `updated` as `20261222T093000Z`, `tag`, `resource` with base64 `data`, `mime`, file name. `en-media` names its picture by the MD5 of the bytes; `en-todo` is a to-do. Read it note by note as a stream: such files can be a gigabyte |
   | Pictures, PDF, sound | a note with the file in it |

   Before writing: "38 notes, 112 pictures, into Polity." The same file twice says so.

5. **A web page.** Insert or the search box: "Bring in a web page", an address. Main fetches it (http and https, 20 s, 10 MB, no cookies, no private network addresses); the window reads it with `DOMParser`, which runs no script, and `@mozilla/readability` 0.6.0 (exact); then the cleaning. A preview, then "Keep": a note of kind `clip` with `source`, its pictures fetched and kept. A page that shows nothing without scripts: say so, and advise to choose the words in the browser and paste them.

6. **From other programs.** Files of these kinds opened with Aven, or dragged onto its sign, go to step 4.

## Tests

Print: made-up notes to PDF, read back with a PDF reader: number of pages, every word there, answers hidden when asked, Hindi whole. Look at each page as a picture. Export and import of the fixtures give the same words. A made-up `.enex` with each kind of thing. A web page from a small server here, with scripts, hidden parts, a huge table, no article.

## Done when

- [ ] The owner's 59 KB question set prints with answers at the end, and not one line cut at the edge of a page.
- [ ] Every fixture goes out as Markdown and comes back with every word.
- [ ] A damaged file brings in what can be read, and names what cannot.

**Not now.** Word files, web pages that need a sign-in, sharing by link.
