# The old Aven's data

What phases 2 and 3 have to read. The old app was Electron 33 with Chromium's own database. **It is only ever read, from a copy.**

## Where it is

`%APPDATA%\Aven`: `IndexedDB\app_aven_0.indexeddb.leveldb` with `…blob` beside it, and `Local Storage`. A second database named `http_localhost_5180…` is the developer's and is left alone. The old program itself is in `%LOCALAPPDATA%\Programs\Aven`.

The old app also wrote a Drive folder "Aven Notes": `notes\<title>--<8 letters of the id>.md`, `attachments\<uuid>.<ext>`, `ink\<note id>.json`, `aven-structure.json`, `sync-manifest.json`. **It is not complete**: pictures, recordings, history and comments may be missing. It is the second choice, for when the old folder is gone. The third is an export file `aven-export.json`.

`src/main/old/profile.ts` reads the first kind (`reference/read-old-library.mjs` is where it came from). It copies the folder, lets Electron open the copy under the old address (`app://aven`), reads every record, and checks that the original has not changed. Opening an old folder with a newer Chromium changes its format for good, which is why the original must never be opened.

## The database `aven`, version 2

**notes** `{ id, title, body, boxes[], notebookId, tags[], kind, captureMeta, pinned, deleted, createdAt, updatedAt, recordings[], comments[], pageSize, pageStyle, fontStyle, textSize, mainX, mainY }`

- `body` is Markdown (below). `tags` are written `#polity` or `#polity/constitution`.
- `kind` `'clip'`: something captured from the web; `captureMeta` has its address.
- `boxes` `{ id, title, body, x, y, width }`: floating side notes.
- `recordings` `{ id, mime, duration, size, createdAt, name }`: the sound itself is in `attachments`.
- `comments` `{ id, quote, text, author, createdAt }`: tied to the first place where `quote` stands.
- `pageSize` standard 760, a4 794, wide 1280, extrawide 1800, canvas 2800, full. `pageStyle` blank, ruled, grid. `fontStyle` sans, serif, slab, mono, script, handwritten. `textSize` px.

**notebooks** `{ id, name, … }`, the first is `nb-inbox`. **tasks** `{ id, text, done, noteId, createdAt, doneAt, dueDate }`.

**meta** by key: `scratchpads` `[{ id, title, text }]`; `savedSearches` a list of query texts; `notebookOrder` a list of ids; `spaces` `{ v: 1, items: [{ id, name, notebookIds, pinnedNoteIds }] }`; `homeLayout`, `railHidden`, `railSectionOrder`, `seeded` are not needed.

**attachments** by `id`:

| Kind | Record |
| --- | --- |
| a picture | no `kind`; `mime, width, height, bytes, size, createdAt, name?, ocr? { status, text, lang, … }` |
| `audio` | `mime, bytes, size, duration, createdAt, name` |
| `document` | `mime, name, size, bytes`. How a note points at it is not known: look at real records, and put any that no note mentions into the report |
| `drawing` | `width, height, strokes, points, createdAt, updatedAt, hidden?`; shown in a note as `![…](attachments/<id>.svg)`, or drawn over a picture |
| `pageInk` | `id 'ink:<noteId>', noteId, version, width, height, strokes, points, updatedAt, geometry?` |
| `revisions` | `id 'rev:<noteId>', noteId, list [{ id, at, title, body }]` |

`Local Storage`: `aven.theme` (light, paper, dark), `aven.ui.scale`, `aven.page.default*`, `aven_gemini_config` (**holds the key as plain text: it goes straight into `secrets` in phase 11, and never into a log, the window or `legacy`**), `aven_supabase_config` (ignored).

## The Markdown

Read by `src/shared/legacy/`; it keeps every letter of eleven real notes and of 3,000 random ones.

- A single new line is a line break. Headings `#` to `###`. Lists `-`, `*`, `1.`; to-dos `- [ ]`.
- `**bold**`, `*italic*`, `_italic_`, `~~strike~~`, `` `code` ``, `==yellow==`, `=={green}green==`, `=={blue}blue==`, `^^super^^`, `^^{sub}sub^^`, a backslash before a sign.
- `[[Title]]`, `[[Title#heading|words]]`. Web addresses only http, https, mailto.
- Pictures `![caption|60%](attachments/<uuid>.png)` or `|180px`, inside bullets too. The old app could also play a video; how it was written is not known for certain, so a `![…](…)` with a video address is read as a link.
- `> [!note] Title`, also tip, warning, question. Tables with a line of dashes. Code between three backticks; `html:live` is kept as code.
- One old fault: linked pictures were written `[![alt\](picture)](address)`. `readBody` mends it.

In Drive files only: a head between two `---` lines with `aven: 1`, `id`, `title`, `notebook` (its name, not its id), `tags`, `pinned`, `deleted`, `created`, `updated`, `bodyLength`; and blocks between `<!-- AVEN_…_START -->` and `<!-- AVEN_…_END -->` that the sync added: words read in a picture, a summary of the drawing, side notes. `readNoteFile` takes them out.

Anything not understood stays as plain text, and the original record is kept in `legacy`.

## Pen marks on a page (`pageInk`)

`strokes` `{ tool: 'pen' | 'highlighter', colour: red | blue | green | yellow | ink, size: 1 | 2 | 3, pts }`. Unpack with `unpackPoints(pts, 10)`. Points are in the sheet's own px from its inner top left corner; the drawing is `width` wide (760 for a standard page).

They were placed by position only, so they fit just as long as the page is laid out exactly as it was on that day. `reference/old-page.css` has the three layouts the old app had. Results so far, with the real letters of Windows missing here: one real note came out right (32 of 34 strokes became real underlines and highlights, 2 ticks stayed as drawings, none lost); another, drawn weeks earlier on another layout, did not.

## What the notes look like

Seen in 74 notes, of which 21 were read. About 30 have no title, no words and no picture. About 12 are samples the old app made itself: ids beginning `n-`, a notebook "Thesis — retrieval", tasks `t-consent`, `t-draft`, `t-lab`. The rest are study notes in five notebooks: `- ==**Term**==: meaning`, arrows `----->`, slide pictures at 14 to 91 % inside bullets, tables of one cell with an answer, question sets of 59 KB, trees drawn with `├──`, PDF text with `●` alone on a line, and a page pasted from a newspaper with 35 pictures from the web, nearly all of them its buttons and logos and one a counting pixel.
