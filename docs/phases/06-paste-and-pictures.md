# Phase 06: pasting, pictures and files

**Goal.** What is pasted looks at once as if it had been written here, and pictures are easy to size, look at and use.

**Read.** `src/shared/text/tidy.ts` with its test, `src/shared/legacy/markdown.ts`, `src/editor/plugins/pictureView.ts`, `src/app/note/Toolbar.tsx`, `docs/note-format.md`.

**The owner gets.** Win+Shift+S, Ctrl+V, and the slide is in the note. Text from a PDF without broken lines. Text from a chat with its headings and tables. Pictures opened large. Files kept with the note.

## Steps

1. **`src/editor/plugins/paste.ts`**, in this order:
   1. *From Aven itself*: everything stays as it was.
   2. *HTML* (web, Word, Excel, chats, PDF readers), when it is more than a lone picture. Clean it before ProseMirror reads it: drop `script`, `style`, comments, hidden parts and Office's own tags; Word's `mso-list` paragraphs become real lists; `h4` to `h6` become small headings; `b`, `strong`, `font-weight ≥ 600` bold; a coloured background becomes the nearest highlight, letter colours go; `data:` pictures are kept with `addFile`; web pictures become a chip "Picture from example.org. Get it", no bigger than a few words, and with more than one "Get all": **nothing is fetched without a press** (`'web.picture'`, http and https only, 20 MB, 15 s). Old notes have such chips too (`pictureView.ts` shows them already, without the button): one has 35, nearly all buttons and logos of a newspaper. So "Get all" leaves out what is under 32 px high or wide, and "Remove all chips" stands beside it, as one undo step.
   3. *Pictures*: every picture file on the clipboard goes through `addFile` and in at the caret. While it is written a grey box of its size holds the place.
   4. *Plain text*: if it is clearly Markdown (two or more of: a heading line, `**`, a list, a table row, a code fence), read it with `readBody`; else lines become paragraphs.
   Ctrl+Shift+V: always plain, never read as Markdown.

2. **Tidy after paste.** If `looksBroken()` says so and the setting is on (Writing: "Tidy up text pasted from a PDF"), the pasted part, and nothing else, goes through `tidy()` as a step of its own. A toast: "Lines joined and bullets made. Undo" brings the raw text back. With the setting off the toast offers "Tidy up".
   Also a command `tidy` in the More menu, for chosen words or the whole note.

3. **Copying out.** `clipboardSerializer`: highlights, colours and sizes also as plain `style`, tables with borders, hidden answers open, pictures as `data:` when there are at most ten, so that Word, Docs and mail show them. As plain text: bullets with "-", tables with tabs.
   Right press in the words: Cut, Copy, Paste, Paste as plain text (Electron shows no menu of its own).

4. **Drop** files from the Explorer at the place of the pointer: pictures as pictures, others as files.

5. **A picture's own tools**, when it is chosen: 25, 50, 75, 100 %, caption (typed under the picture, Enter leaves it), look at it large, draw on it, copy, save as, delete. The same by right press.
   **Large view**, `src/app/note/PictureView.tsx`: the whole window, the wheel zooms at the pointer (the only place in Aven where anything zooms), drag to move, ← → to the other pictures of the note, its pen marks on it, Escape back to where one was.

6. **Files.** Insert, "Picture" and "File". A file is a chip with name and size. A press opens it with the program the computer has for it: from a copy under its real name in `userData/Opened/`, since the library's own files are never handed out. Programs and scripts (`exe, bat, cmd, com, ps1, vbs, js, jar, msi, scr, lnk, reg, hta`) can only be saved, with a word why. Up to 200 MB. The folder is emptied at each start, of files Aven put there.

7. **The toolbar keeps what matters.** Today what stands last goes into More first. Give each group a rank: undo and size leave first, then x² x₂, then quote and code; B I U S, highlight, key term, bullets and to-do stay longest. At 683 px at least these must be seen: Insert, kind of text, B I U, highlight, bullets, More, Draw.

## Tests

`test/paste.test.ts` with saved clipboard texts in `test/fixtures/paste/`, all made up in the shape of: Word, Excel, a web page, an AI chat (HTML and plain), a PDF reader, a mail. No word lost, no style left, right lists and tables. App: paste a picture twice, one file on disk; paste, undo, redo; a web page with a picture asks the internet for nothing; `keys.mjs` and `quiet.mjs` green.

## Done when

- [ ] A made-up page of a PDF with 40 broken lines pastes as clean paragraphs and bullets, and one undo shows the raw text.
- [ ] A chat answer with a table pastes with the table.
- [ ] A 10 MB picture appears within a second, and typing goes on meanwhile.
- [ ] At 683, 900, 1093 and 1360 px the toolbar is one row with nothing cut.

**Not now.** Cutting or turning pictures, pictures from a camera, a list of all files.
