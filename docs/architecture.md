# How Aven is built

```
 window (React)                      bridge             main process (Node)                 disk
 src/app        what is shown        window.aven        src/main/library   notes, search    %APPDATA%\Aven 2\Library\
 src/editor     the note itself      one door,          src/main/main.ts   window, files      library.db      (SQLite)
 src/shared     used by both         checked names      src/main/keeper    open, mend       files\ab\<id>.png
                                                        old/ bring in old notes              backups\library-<day>.db
```

The window shows and edits. It has no Node, no network and no file access; a strict content policy blocks anything else. Everything it needs it asks for by name through `window.aven.call(name, args)`. `src/app/state/library.ts` turns that into `library.readNote(id)` and so on, with the types of the `Library` class itself.

## Files

| Folder | What is in it |
| --- | --- |
| `src/shared/api.ts` | The two doors: `LIBRARY_CALLS`, `LibraryApi`, `APP_CALLS`, `AppApi`, `News`, `AvenBridge` |
| `src/shared/old.ts` | Bringing in old notes: what the two sides tell each other, the report and its text to send |
| `src/shared/pads.ts` | The scratch pads as a setting |
| `src/shared/trouble.ts` | The words for each way something can fail, and for what a mending gave |
| `src/shared/doc/` | `types.ts` the note as JSON, `read.ts` `readFacts(doc)`: words, links, files, what it has; `headings.ts` headings as links know them, and what a link to one says; `contents.ts` the lines of a contents list; `todos.ts` which to-do a press means; `ids.ts` |
| `src/shared/ink/` | `box.ts` the sizes of a drawing box, `points.ts` packing, `match.ts` what a stroke means, `draw.ts` strokes to a picture, `settle.ts` where the strokes of an old page belong and whether that is sure, `oldPage.ts` what main and the hidden page tell each other |
| `src/shared/legacy/` | Reads the old app's Markdown and Drive files: `readBody`, `readInline`, `readNoteFile`; `check.ts` compares letter by letter, `strokes.ts` old pen strokes |
| `src/shared/markdown/` | A note as Markdown, for people: `write.ts` a writer for each mark and block, in Markdown and in HTML (merged cells, the visible line of a hidden answer), `contents.ts` a contents list, `anchors.ts` the words after "#" that lead to a heading, `words.ts` which signs in the words have to be written another way. Used by the Drive copy, later by export. `src/shared/ink/svg.ts` makes the picture of a drawing box |
| `src/shared/drive.ts` | How the Drive copy stands, what can come of choosing its folder, and the words for it |
| `src/shared/back.ts` | Bringing back from the Drive copy: what was found, the report and its text to send |
| `src/shared/ai.ts` | What window and main tell each other about the helper, and the words for each way it fails. Never the key |
| `src/shared/ai/` | `send.ts` what is sent (`readable`) as the Markdown `readBody` reads, and whether an answer can carry a part (`carries`); `answer.ts` an answer and questions as blocks; `shape.ts` two notes that say the same |
| `src/shared/ocr/` | `clean.ts` what is kept of the words read in a picture, `words.ts` what the window and main tell each other about them |
| `src/shared/search/` | `parse.ts` typed words to a `Query`, with the special words it does not know; `found.ts` why a note was found: the words round the found one, marked with `char(2)` and `char(3)`, whole words, cut between whole letters |
| `src/shared/text/` | `days.ts` days of this computer's clock (never from `toISOString()`), `dayIn.ts` a day typed at the end of a task, `tidy.ts` mends pasted text, `keyName.ts` names a key press, `clusters.ts` letters the browser takes for one (a halant and what follows), and what a key does between them |
| `src/shared/paste/` | What is pasted, as a note's blocks, without a browser: `html.ts` and `tables.ts` from a tree of the HTML, `plain.ts` plain text and Markdown, `broken.ts` what a PDF broke, `colour.ts` |
| `src/shared/files.ts` | Limits, which names are programs, the words of a web picture that did not come |
| `src/main/` | `main.ts` start, `window.ts` the window and how it closes, `doors.ts` the two doors, checked |
| `src/main/library/` | `schema.ts` tables, `base.ts` database, `places.ts` spaces, notebooks, tags, tasks, settings, `notes.ts` notes, versions, files, `lists.ts` the lists, the search with what each note was found by, saved searches, `order.ts` tags on many notes, renamed and taken off, a second copy, `links.ts` what links can point at, their names, rows by id and what points here, `todos.ts` the to-dos of all notes (kept in memory by note and `rev`) and the ticking of one, `readWords.ts` the words in pictures: which wait, what was read, what the owner made of it, `copied.ts` what the Drive copy reads and writes down, `back.ts` taking in what a Drive copy holds: it only adds, `comments.ts` remarks on words, `attach.ts` files written beside the database and pictures put into a note that is not open, `ink.ts` old records and the pen marks made from them, `library.ts` the `Library` itself, with all that takes in old notes, `search.ts` "which notes" as SQL, `safety.ts` safety copies, `trouble.ts` why something failed, `recover.ts` mending, `lend.ts` a list of tables for a file that lost its own, `whole.ts` files written whole or not at all |
| `src/main/secrets.ts` | Keys, locked by the computer (`safeStorage`), in `userData/secrets.json`; nothing is kept where it cannot lock. See "The helper" |
| `src/main/about/` | Settings, About: `about.ts` the door, `facts.ts` "Copy facts for help" (fixed words and numbers only; `test/facts.test.ts`), `troubles.ts` the kind and time of the last troubles, in `userData/troubles.json`. The licences are `dist/licences.json`, made by `scripts/licences.mjs` from what ends up in the bundles, the packages copied beside them and the font files |
| `src/main/agent/` | AI apps (phase 13b). `actions.ts` the one list both doors call (`read.ts`, `edit.ts`, `organise.ts`; each action with its words, its JSON Schema, and `run(app, input)`), `check.ts` the inputs against the schema, `agent.ts` on or off, the app's name, the brake, safe words for errors, and the owner's "Undo", `apps.ts` the switches and apps in `ai-apps.json` beside the library, `undo.ts`, `picture.ts` and `shrink.ts`, `window.ts` a change through the window, `pipeDoor.ts` the pipe an app on this computer comes through, `appName.ts`, `extension.ts` the extension file into Downloads and the lines for other apps, `setup.ts` in the running app, `hook.ts` the test hook (only with `AVEN_PROFILE`), `online/` the online door. See "AI apps" |
| `src/main/agent/online/` | The online door: `door.ts` the switch, "Go online" and "Go offline", `http.ts` the server on 127.0.0.1 and its checks, `signIn.ts` signing in (OAuth 2.1), `page.ts` the page that lets an app in, `store.ts` `ai-online.json` (port, apps, token hashes), `known.ts` what Aven knows of Claude's and Gemini's addresses, `redirect.ts`, `cimd.ts` an app named by its description's address, `protocol.ts` one message by the toolkit, `tailscale.ts` Funnel, `tray.ts` the sign by the clock and "Start with Windows" |
| `src/aiServer/` | The server an AI app on this computer runs: a program of its own, bundled by `scripts/ai.mjs` for Node 18 into `dist/ai` with the extension file `Aven.mcpb` (beside `app.asar` once installed). `main.ts` the protocol over stdio, `ask.ts` one call over the pipe, starting Aven |
| `src/shared/agent/` | Markdown for AI apps (`write.ts`, `read.ts`), whether a block comes back from it (`survives.ts`), words changed in place (`words.ts`), taking one change back block by block (`merge.ts`), what Aven and the server agree on (`door.ts`) and how they know each other (`proof.ts`) |
| `src/main/ai/` | `gemini.ts` the only file that knows Google; `jobs.ts` the instruction of each job; `onlyPicture.ts` a picture without what a camera wrote beside it; `helper.ts` the door: the key, one question at a time |
| `src/main/ocr/` | Reading the words in pictures. `reading.ts` which picture and when, `computer.ts` the computer's side (idle, battery, making a huge picture smaller in a hidden window, starting the process), `reader.ts` the process that reads, `worker.cjs` its reading thread; both shut off from the network. A picture with Hindi on it is read a second time in Hindi alone, for its numbers only (`src/shared/ocr/numerals.ts`). `scripts/build.mjs` puts them, tesseract.js, its core and the two languages into `dist/ocr`, which stays outside `app.asar` |
| `src/main/drive/` | The Drive copy. `drive.ts` when it is written, `copy.ts` one round of it, `anchors.ts` the headings that its links name (export too), `put.ts` how one file gets there, `names.ts` names that Windows takes, `disk.ts` all it asks of the disk, `folder.ts` whose folder it is and making it, `place.ts` where it may lie and where Google Drive is, `door.ts` what the window asks of it. See "The Drive copy". And back: `look.ts` opens a copy, `exact.ts` reads one exact note, `back.ts` the run, `backDoor.ts` what the window asks. See "Bringing back" |
| `src/main/keeper/` | `keeper.ts` opens and checks the library, copies, mending, looking into a copy; `rescue.ts` words kept aside at closing |
| `src/main/voice/` | `voice.ts` a recording while it is made: its part files in `Recording/`, keeping it, what was left over; `allow.ts` who may use the microphone |
| `src/main/files/` | `files.ts` keeping, opening and saving files, the clipboard, getting a web picture; `serve.ts` a recording or a video given in the parts the player asks for, `web.ts` the fetch itself, `sniff.ts` a picture by its first bytes, `names.ts` safe names. Large files are read and written in parts, first into `Library/files/parts`, which is cleared at each start |
| `src/main/old/` | The old Aven's notes. `old.ts` answers the door; `held.ts` whether the old Aven is open, `profile.ts` (the old folder), `drive.ts`, `bundle.ts` read, all into the shape of `types.ts`; `key.ts` the old Aven's key, read out of the bytes of its `Local Storage` (`leveldb.ts`) without any copy, `turn.ts` one note, `files.ts` what stands beside it, `bring.ts` the run, `numbers.ts` its report; `ink.ts` places old pen marks, `oldPage.ts` opens the hidden page for it |
| `src/print/` | The hidden page notes are printed from (`aven://print/`, built into `dist/print`): `render.ts` draws notes with the schema's own drawing, read-only, also for the preview in the dialog; `print.css` paper, `page.css` the A4 sheets. See "Printing" |
| `src/main/print/` | `print.ts` the door: preview, PDF and paper, progress and stop; `page.ts` the hidden window |
| `src/shared/import/` | Files coming in: `types.ts` the kinds and what both sides are told, `text.ts` bytes as words, `markdown.ts` a Markdown file, `plainText.ts` a text file, `html.ts` a page of HTML and the text of an exported note, `xml.ts` XML in pieces, `enex.ts` exported notes (.enex), `fits.ts` blocks held against the schema. See "Coming in" |
| `src/read-page/` | The hidden page that reads them (`aven://read-page/`, built into `dist/read-page`): DOMParser, the cleaning of a paste, Readability for web pages |
| `src/main/import/` | `door.ts` the door, `walk.ts` what was chosen as a list of files and what a note may name, `bring.ts` one run (looked at or brought in), `resolve.ts` what a note names, `headings.ts` which heading "file.md#words" means, `enexFile.ts` a file of exported notes read in pieces, `page.ts` the hidden window |
| `src/app/files-in/` | The dialog of files coming in |
| `src/main/export/` | `export.ts` the door; `markdown.ts` notes as Markdown with their files; `everything.ts` the Drive copy's writer run on a snapshot of the database; `newFile.ts` a new file beside those there, never over one, and where nothing is written |
| `src/old-page/` | That hidden page (`aven://old-page/`, built into `dist/old-page`): `sheet.css` the old app's three layouts, `sheet.ts` a note laid out in them, `main.ts` finds the words under the strokes and draws the page |
| `src/editor/schema/` | `noteSchema()`: every mark and block a note can hold |
| `src/editor/commands/` | `registry.ts` all writing commands, `keys.ts` their keys, `kinds.ts` what they are made of, `contents.ts` Insert, Contents, `penMarks.ts` hiding and clearing pen marks, `table.ts`, `wrap.ts`, `answers.ts` show or hide all answers, answer tables into hidden answers |
| `src/editor/composing.ts` | What Hindi typed with an input method needs: waiting for the end of a word, and the sign without width beside pictures |
| `src/editor/plugins/` | `fitTable.ts`, `wideTable.ts` the frame of a table wider than the page, `videoView.ts` a video's player, `videoFacts.ts` what a video says of itself, `oneAtATime.ts`, `folding.ts` folds, remembered apart from the note, also those open for a visit only (`showHere`), `hiddenAnswer.ts` hidden answers: their arrow, and which are open in this visit, `paste.ts` what comes in by Ctrl+V or a drop, `readDom.ts` pasted HTML read by the browser, `copyOut.ts` what goes on the clipboard, `fileView.ts` a file chip, `find.ts` finding and lit words, `noteLinks.ts` a link as shown, `headings.ts` the headings with their places, `headingIds.ts` a heading cut and pasted keeps its id, `contentsView.ts` the contents list, `linkPicker.ts` what "[[" hears, `pictureView.ts`, `drawingView.ts` a drawing box and its lower edge, `drawingKeys.ts` what keeps a key from taking a box, `drawingPicture.ts` a box as PNG, `hindiKeys.ts` Hindi written right before other letters, `hindiSpacing.ts` what letter spacing passes over, `webLinks.ts` a web address that is pressed, `undoSteps.ts` |
| `src/editor/pen/` | `penLayer.ts` what a stroke does to words and pictures, `sheet.ts` the clear sheet that takes the pointer, `boxes.ts` the pen and drawing boxes, `pointers.ts` pen, finger and palm, Shift, `inkMark.ts` marks on words, `importInk.ts` old strokes, `words.ts` where each word is |
| `src/app/state/` | `tasks.ts` what is done to tasks, `todos.ts` the to-dos on the Tasks page, `writing.ts` the look of new notes, `actions.ts` all that is done from menus, keys and dragging, each with its Undo, `app.ts` the one store, `saver.ts`, `savers.ts` all words not yet on disk, `library.ts` and `ask.ts` the doors, `trouble.ts`, `look.ts` |
| `src/app/voice/` | `recorder.ts` the recording that runs (kept outside the note views), `put.ts` putting it into its note, `Strip.tsx`, `RecordingTools.tsx` Insert and the player's menu. The player itself is `editor/plugins/recordingView.ts`, the remembered place `recordAt.ts` |
| `src/app/old/` | The dialog and the report; `run.ts` keeps the state while the dialog is closed |
| `src/app/back/` | Bringing back from the Drive copy: `run.ts` keeps the state while the dialog is closed, `BringBack.tsx` the dialog, `BackReport.tsx` |
| `src/app/recover/` | The screen shown when the library cannot be opened |
| `src/app/note/` | The open note: `menuKey.ts` the menu key on a chosen picture, drawing, file or recording, `held.ts` the one editor of the window and the note it holds, `NoteView.tsx`, `useOpenNote.ts`, `PictureTools.tsx` with `pictureActions.ts` and `PictureView.tsx` the large view, `DrawingTools.tsx` a box's bar and menu, `WebBar.tsx`, `EditMenu.tsx`, `pasteHost.ts`, `FindBar.tsx`, `Lit.tsx` words lit after a search, `LinkPicker.tsx`, `LinkedFrom.tsx`, `Outline.tsx`, `WordCount.tsx`, `folds.ts` what is kept of folds, `Comments.tsx` the box beside the words, `CommentList.tsx` all of a note, `typed.tsx` a field whose words are kept, `commentRows.ts`, `useNoteLinks.ts`, `useArrive.ts` what is done once a note is open, `toTop.ts` a heading to the top of the pane and the room made for it, `HeadingLinkButton.tsx`, `ContentsMenu.tsx`, tools and menus |
| `src/app/{home,search,settings}/` | The other screens; `home/widgets.ts` and `Customize.tsx` which parts Home shows |
| `src/app/tasks/` | The Tasks page: `TasksPage.tsx`, `TaskRow.tsx`, `NoteTodoList.tsx`, `AddTask.tsx` (also on Home), `DayMenu.tsx` |
| `src/app/search/` | `SearchDialog.tsx` the box, `offers.ts` what fits the special word being typed, `found.tsx` the marks and the words about unknown ones |
| `src/app/list/` | `NoteList.tsx`, `ListRow.tsx`, `useRows.ts` what pointer and keys do, `NoteMenu.tsx`, `SeveralBar.tsx`, `Resizer.tsx` |
| `src/app/shell/` | `Sidebar.tsx`, `SideRow.tsx` a row and its renaming, `placeMenu.tsx` what a right press offers, `sideDrag.ts`, `sections.ts` |
| `src/app/ui/` | Shared parts: `Menu.tsx` (with a field that filters), `pickers.tsx` (notebook, tag), `drag.ts`, `controls.tsx` (Button, IconButton, Segmented, Switch, Tick, Stepper, Dialog, Kbd), `layers.tsx` (Popover, useMenu, useLayer), `onlyWindowLeft.ts` for a field that keeps its words when it is left, `hindiFields.ts` Hindi before other letters in every field, `icons.ts`, `Tips.tsx` |
| `mockups/` | Screens drawn with the real parts, not connected yet |
| `test/` | `*.test.ts` quick tests, `fixtures/` made-up notes, `app/` tests that use the real app; `hand.mjs` moves the real mouse, `keyboard.mjs` presses the keys of Windows itself, `penFrames.mjs` measures the frames that show a line being drawn, `pasteWords.mjs` holds the words around what is pasted, `holds.mjs` tells by name what held up the main process, `moreTools.mjs` presses what is under More, `realInk.mjs`, `realAnswers.mjs`, `realPrint.mjs` and the other `real*.mjs` need `REAL_NOTES`; `pdfKit.mjs` reads PDFs with MuPDF, a package for tests only. Of a release: `walk.mjs` walks every wish of `demand.md` (`wishes*.mjs`), also on the installed Aven (`AVEN_PROGRAM`, the Windows job `walk`, asked for with `[walk]`), and `controls.mjs look` / `press` opens every screen and presses every control |

## The tables

| Table | Holds |
| --- | --- |
| `notes` | One row per note: `title`, `doc` (JSON), `text` and `has` (made from the doc), `page` (look), `pinnedAt`, `trashedAt`, `rev` |
| `notebooks`, `spaces`, `tags`, `note_tags` | Places. A notebook may stand in a space. A tag is a path: `polity/constitution` |
| `links`, `note_files` | Made again from the doc at every save |
| `tasks`, `comments`, `searches` | Beside the notes. A removed task or saved search keeps its row (`deletedAt`) |
| `files` | Pictures, recordings, documents. The id is the hash of the bytes, so the same picture is kept once and never changes. `words` holds what was read in it; `readAt` when (null: it waits), `tries` how often reading failed (three and it is given up), `fixedAt` when the owner typed over the words, which nothing then writes over |
| `versions` | Older texts, packed |
| `settings` | `key` to JSON |
| `ai_changes` | "What AI apps did": one row for each change an app made, by which door and online by which sign-in, with what takes it back (the History version that holds the note as it was, and `after`, the note as the change left it, packed) |
| `legacy` | Every record of the old app, exactly as it was. The first under its id, each later one under `id@time`. `newId` is what it became here (null: left out, or a file that is missing), `rev` that of the new note at that moment. Kinds: `note`, `file` (pictures, recordings, documents, drawings), `pageInk` and `revisions` (by the id of the note), `notebook`, `space`, `task`, `search`, `scratchpad`, `meta` |
| `outbox` | What the Drive copy still has to write. A row goes when all of it is written, and only if no newer change came meanwhile |
| `copied` | What Aven wrote into the folder of the copy: by kind and id, its place there and the hash of what was written. The kinds stand in `copied.ts` |
| `find` | Search words (FTS5), to be compared and never shown: all in NFC, without `char(2)` and `char(3)`, and without the joiners in Hindi words (`toCompare` in `found.ts`; typed words lose theirs in `parse.ts`). What is shown of a found note comes from the note itself: title, body, extra (the first line the tags, then the words in pictures). Made from the notes |

`has` is a list of words with spaces around each: ` picture hl:green open-todo `. Search uses it for `has:` and `hl:`.

## How a letter is saved

The window has **one editor**, made once (`useKeptEditor`). It keeps its note also while Home or Tasks is shown, and what is typed or put into it is saved from there (`held.ts`), whether or not the note is on the screen. A to-do ticked on the Tasks page goes into the editor when that note is under the eyes, was typed in since it was opened, or still waits for a picture; one undo takes it back there. Any other goes into the library (`Todos.tickTodo`), and the editor lets go of that note first. The two never cross, on a slow disk too: a tick waits for a note that is just being opened (`opened`), and a note opened while a tick is being written is read after it (`open.ticking`). Whatever changes notes past the window calls `reopen()`: the note under the eyes is read anew, one that is only kept is let go of. Looking at a note again reads it from the library anew, but after a tick in the editor.

Typing makes a ProseMirror transaction. `useOpenNote` hears `update` and tells the `Saver`. 400 ms after the last key, and never later than 2 s, the saver reads the document and calls `saveNote(id, { doc }, rev)`. In one transaction the library keeps an older version if it is time, writes the note, and makes its words, links and files again. `rev` goes up by one. If `rev` is not the one the change started from, the change is not written: the text that is there becomes a version, and the words go into a second copy. A save that fails is tried again every 3 s, and the footer says so. Closing waits up to 4 s for the last save.

Rules that keep this safe:

- Move, pin, trash and tags do not change `rev`, so they never collide with typing. Each answers what it changed (`move` the notebooks from before, `renameTag` a `TagChange`), and Undo hands that back in one call (`moveBack`, `trashAgain`, `setPins`, `undoTags`), so that it is one transaction too. `actions.ts` keeps these steps until Aven closes, the newest first.
- After a save the window reads again only the first 200 rows of its list (`freshen`); places, counts and a long list are read when something else changes (`refresh`).
- A new note, a move or an Undo never puts a note into a removed notebook: it goes to the Inbox.
- `openDoc(editor, doc)` is the only way to put a note into the editor. It starts a new undo history and returns a function that reads the note; that function throws once another note is open.
- A note with a kind of thing this Aven does not know (a newer one made it) is never shown without it: `nodeOf` answers null, and the window says so (`UNKNOWN`).
- A heading without an id is known by one made from its words and its place among its like (`withIds`). Whatever changes a note past the editor first writes those down (`withHeadingIds`, as `fresh` does for AI apps): else a link could lead to another heading that says the same.
- A new note is only written when something is typed (`Spot.draft`).

## Recipes

**A new thing the window can ask for.** Write the method in `Library` or `Places` (a new file with `class Safety extends Places` if one grows past 400 lines; put it into the chain `Library extends Back extends Copied extends ReadWords extends Todos extends Attach extends Comments extends Links extends Order extends OldInk extends Lists extends Notes extends Places extends Base`). Add its name to `LIBRARY_CALLS`. Test it in `test/library.test.ts`. Now `library.name(...)` works in the window, typed.

**Something that is not the library** (old notes, Drive, AI, printing). The second door. A folder in `src/main/` with one class; one line per call in `AppApi` and `APP_CALLS` in `src/shared/api.ts`, named like `'old.find'`; give it its answer in the list in `main.ts`, which the types insist on. In the window: `ask('old.find')`. What main has to tell by itself goes out as `News` (`{ about: 'trouble', text }`, more kinds as needed), heard with `onNews`.

**A writing command.** An entry in `COMMANDS` with an id in `CommandId`. Put it in `SHOWN` if it can be lit, and in a toolbar group or menu list in `Toolbar.tsx`. Keys only as `Ctrl+Shift+…` that are still free. `test/app/keys.mjs` finds it by itself if it has a key or stands in Insert or Kind of text; otherwise add a check there.

**A key for the whole app.** An entry in `APP_KEYS`, and its check in `anywhere` in `test/app/keys.mjs`.

**A setting.** Of this computer: a field in `Look`. Of the library: `setSetting(key, value)` and `settings[key]`. List it in the table below. Show it with `SettingRow` in its group in `src/app/settings/`; when a group is longer than 60 lines give it its own file.

**A column or table.** One more string in `MIGRATIONS`. Then a test that opens a library made before the change: keep a small one in `test/fixtures/` as SQL text, made with the version before.

**A new block or mark.** Its schema in `src/editor/schema/`, its look in `note.css` for all three themes, its case in `readFacts`, in the Markdown writer (phase 10), and a line in `docs/note-format.md`.

**A slow job** (reading pictures, copying, importing). In a `utilityProcess` (as `src/main/ocr/`), or in small steps with `setImmediate` between them. The main process answers the window; it must never be busy for more than 50 ms. Every write waits until it lies on the disk, on GitHub's Windows for up to 0.2 s: what a slow job writes by itself, and can work out again, goes through `lightTx`, which does not wait. Never a word that someone wrote.

## Settings kept in the library

| Key | Value | Phase |
| --- | --- | --- |
| `scratchPad` | text; only read while there is no `scratchPads` yet | starter |
| `quickNote` | what is typed in the quick note and not saved yet | starter |
| `newTask` | what is typed into "Add a task" and not added yet | 8 |
| `scratchPads` | `[{ id, title, text }]` | 2 |
| `broughtIn` | the last report of the import (`BroughtIn`): numbers, ids of notes worth a look, names of documents | 2 |
| `oldInk` | what became of the pen marks of each old note (`OldInkReport`): ids and numbers | 3 |
| `oldAsked` | the old library was offered at the start and put off | 2 |
| `sections` | `{ order: string[], hidden: string[] }` of the sidebar | 4 |
| `tagsWent` | tags renamed here (their new name) or deleted here (`null`), so that old records do not bring them back | 4 |
| `folds` | by the id of a note, which headings (by `bid`) are folded or open where the note itself says otherwise | 5 |
| `writing` | `{ size, spacing, room, width, paper, font }` as chosen for new notes (a new note is made with size 17 and room `more` where nothing is chosen); `tidy`: text from a PDF is tidied as it is pasted | 5, 6 |
| `pictureFails` | by web address, why its picture could not be got; beside the notes, so that failing changes none | 6 |
| `home` | `{ order: string[], hidden: string[] }` of the parts of Home | 8 |
| `pictures` | `{ read }`: read the words in pictures | 9 |
| `drive` | `{ on, folder, inDrive }`: of this computer, never in the copy. When it was last written stands in `copied` | 10 |
| `backAsked` | a new, empty Aven asked for a copy in Drive and was told no; never in the copy | 10 |
| `backRun` | `{ libraryId }`: a bringing back into a new library that has not come to its end, or whose older texts could not be read yet. While it is there, the copy of the whole library is taken though the library is not empty any more; never in the copy | 10 |
| `broughtBack` | the last report (`BroughtBack`): numbers and ids of notes worth a look; never in the copy | 10 |
| `libraryId` | which library this is; the copy says it in `_aven/about.json` | 10 |
| `ai` | `{ on, model, language, read }`, never the key; never in the copy | 11 |

## When something goes wrong

- An error leaves a door as `[full] …`, `[locked] …` and so on (`trouble.ts`). In the window it is a `Trouble` with `why`.
- A save that fails stays in its `Saver` and is tried again every 3 s. `savers.ts` knows every saver that still holds words; the bar over the window shows why. Closing asks, after writing the words to `Library/rescue/`, and the next start makes a note of them. The window answers `saved`, `kept` or `lost` (`Flushed`), and the question says which.
- `Library/open` is there while Aven runs. If it is there at a start, the file is looked through (`quick_check`). A library that is damaged, gone, empty, or without any note where a safety copy has some, is never opened: the recover screen offers a copy, renames the old files to `damaged-<time>.db`, and fetches from them what is newer (`recover.ts`). `Library/recovering` makes a mending that was cut off go on at the next start.
- A wait for a held file is 1 s (`busy_timeout`), because the whole app stands still meanwhile.

## Recording

The window asks `voice.begin` (main: allow the microphone for sound only; say whether Windows says no, which is told but never believed alone, write `Recording/<id>.json`, keep the computer and its screen awake), then records with `MediaRecorder`, `audio/webm;codecs=opus`, 32,000 bits a second, a piece each second. Each piece goes by `voice.add` to the end of `Recording/<id>.webm`; main puts it onto the disk itself before it takes the next (`sync`, off the main thread). Stop: the sound track is stopped, `voice.end` closes the microphone to Aven, `voice.keep` gives the file a second name in `files/` (a hard link, so a full disk does not stop it; a copy where that cannot be) and writes its row, the window puts a `recording` node into the note and saves, and only then `voice.done` removes the part files. At a start, `voice.left` names what is still there, and it is finished the same way; a note that holds the file already gets no second one. A recording taken out of a note always leaves the text with it in the history (`cutsRecording`). The file itself is never removed.

A video is taken in as any file (`files.ts`); the window then tries whether it plays (`probeVideo`), keeps its length and size beside the file (`setVideoFacts`, once) and puts a `video` into the note, or a file chip where it cannot. Its first picture is drawn from the file each time it is shown or printed; none is kept.

## Bringing in old notes

`old.look` copies the old folder to `OldWork/<time>`, opens the copy in a hidden page at the old address, and counts. `old.bring` then goes on in small steps: a safety copy (only if there is something to write), places, files, notes, the rest. Each note comes in one transaction with its old record, and is read again and compared. A step that is known (`knowsOld`) is passed over, which is how a second run, a stop and a power cut are all the same thing. A note that is here already keeps its notebook, its pin, its place in the trash and its tags; only tags that no earlier record of it had are put on, under the name they have here now (`tagNow`). `News { about: 'old' }` moves the bar.

## Old pen marks

They come as `pageInk` records in `legacy` and wait there. The window asks for them (`ink.place`) after bringing notes in, at the start if some wait, and from Settings. For each note main sends the text, the title and the strokes to the hidden page. It lays the note out in three ages, and `settle.ts` looks for the one, and the small shifts, with which the strokes lie on words best. Then each stroke is asked by itself whether it is certain: every page on which it lies on other words must be clearly worse, also one where a line was written in above it. If enough strokes are certain, the page answers with the note and these marks on their words. All others, and all strokes of a note that is not sure or was changed here since, are shown on pictures of the old page, which go into a hidden answer with the `bid` `old-page`.

`Library.bringInk` writes it: only marks may differ (`sameButMarks`), the text before becomes a version, `updatedAt` stays, `rev` goes up in the note and in its `legacy` rows alike, so the note still counts as not changed here. A `pageInk` row is done when its `newId` is the note and its `rev` is not behind that of the `note` row. Placing again starts from the version before.

The numbers that decide "sure" are `RULES` in `settle.ts`, with how they were found. After a change there run `test/settle.test.ts` and `test/app/old-ink.mjs`, and look at the lines with "on the right ones". `REAL_NOTES=<folder> test/app/realInk.mjs` says in numbers how the strokes of real notes lie on each layout, and nothing of the notes.

## The Drive copy

`Drive` starts a round 20 s after the last write (`poke`), at the latest 5 minutes after the first; every 5 minutes it looks whether something waits. A round (`Copy`) goes only into a folder whose `_aven/about.json` names this library, and never makes that folder: `makeFolder` does, when the person chose it. The order: what a cut-off round had begun, old files that could not be moved, folders of notebooks, then each note (its files, the exact note, the readable one), other files, places, once a week the safety copy, `about.json`.

`put` writes every file. It holds the hash of what lies there against `copied` (someone else changed it: into `_aven/trash/<day>/` first), writes `<name>.part-aven` to the last byte, looks again, and renames. What makes it safe to stop anywhere:

- `going` in `copied` is written before the file, and lies on the disk before the file gets its name (`onDisk` syncs SQLite's journal beside the app): at the next start, also after a power cut, a file that got its name is known by its hash, and half a one is removed.
- A file with a new name leaves its old one as `old`, which stays there until that one lies in the trash.
- A folder of a notebook keeps the notebook's name beside it. If it changes, all notes of it are written again.
- When a note gets another place, the notes that link to it are put into `outbox` (`tellLinked`). No note changes by that.

While more than 100 notes wait, SQLite's journal may grow (`longJournal`). Putting it into the library holds the main process for up to a second on a slow disk, so `Drive` does that when nobody has touched the computer for 3 s (`journalIn`), at the latest at 256 MB. Whatever cannot be written or read now ends with `Later`, and its row stays; a folder that is gone or a full disk ends the round with `Stop`. `test/driveKilled.test.ts` stops it before, in and after each single write; `test/app/driveKit.mjs` holds a copy against its library without any code of Aven's.

The person chooses the folder (`DriveDoor`). The window names no place: it says "the one you found" or "the one above", and any other is asked for by the system's dialog. `refused` (`place.ts`) says no to the old Aven's folder (by its name, and by a `manifest.json`, `sync-manifest.json` or `aven-structure.json` beside `notes/`, or by how its notes are named), to a copy itself, to Aven's own folder and to that of the old library; it looks at every folder above too, and at the true place behind a link. `makeFolder` asks it once more, so nothing can pass it by, and looks at a folder "Aven Library" that is there already: it may be the old folder under a new name, or a link into it.

`again` in `copied` is there while every file has to be held against what it should be: after "Write everything again" (`all`), and in a folder this library wrote to before and does not know any more (`folder`, then `known`), as after another folder was used, on a new computer, or after the library was mended from a safety copy (`mendedWithCopy`): what it knows of the folder is then older than the folder. Then what Aven wrote before (`before`; a readable file is known by how it begins) goes to the trash there without being told as someone else's, and a note there that is newer than here, or not here at all, stops it (`newer`) until it was brought back.

## Bringing back

`BackDoor` looks into a chosen copy (`openCopyOf`): it counts, and for a new, empty library it fetches `library-copy.db` into `BackWork` and checks it there. `BringBack` then goes in small steps, and `library/back.ts` writes each in one transaction. The folder is only read, and the writer of the copy stands still meanwhile (`Drive.apart`).

- **A new library** (`isNew`: nobody has written or made anything) takes places and settings just as they were, `libraryId` too, then each exact note with its pictures first, then what only the copy of the whole library has: notes that are not there as files, older texts, old records. So the exact notes decide what is current.
- **A library in use** only gets more: a note by its id, a notebook or space by its id, else by its name. The text changed last stays, the other goes into the history. Pin, notebook, trash and tags are decided here.
- **Before the first write** the safety copy `before-bringing-back-…` is made and checked. Until then each step is tried and taken back (`tryOut`), to know whether it would write anything: a second time nothing does.
- What cannot be read now is counted, never passed over, and a second run brings it. What is not a whole note (`readExact`) is counted as damaged.
- The steps do not wait for the disk (`oneStep`). Every tenth is put on the disk beside the app, so that a note typed in meanwhile has little to wait for. The report at the end waits, and with it all that came before.

`test/app/driveKit.mjs` holds the library that came back against the first (`compareBack`).

## AI apps

Every action goes through `Agent.call(door, app, name, input, signin?)` (`agent/agent.ts`): the switch of that door, who is asking (on this computer a name; online a sign-in), the brake, the input held against the action's JSON Schema, then `run`. What goes back holds no path, error text or setting. Reading changes no byte of the library; the apps' visits are in `ai-apps.json` in Aven's data folder. Every change is one `Library` method (`library/aiLog.ts`) in one transaction: History first ("before Claude changed it"), the change, a row of `ai_changes`.

**A change of a note** goes through the window (`agent/window.ts`, `app/state/agent.ts`). The window saves what was typed, waits for two quiet seconds in that note (20 s at most), asks main to plan the change against the library as it now is, applies it to its editor as one step (`editor/agentApply.ts`, only what differs, so the caret stays) and has it written in the saver's turn (`Saver.through`), so a letter typed meanwhile is saved after it. A note the editor does not hold is written at once. A change against an old `rev` is refused.

**Markdown.** A block is written anew only if `read(write(block))` equals it, its `bid` aside (`shared/agent/survives.ts`); else the app is told what would be lost and to use `replace_words` or `format_text`, which change words in place.

**Undo** (`agent/undo.ts`): a note not changed since comes back byte for byte, its time too; one changed since gets back only the blocks the change touched and nobody changed since (`shared/agent/merge.ts`). A block is known by its id; another that says the same is never taken for it. An app cannot take back the making of a note that was written in since; the owner can, and is told.

**The brake** counts the notes changed (100), put into the trash (20) and made (300) in an hour. On this computer an app has only the name it gives, so all that comes by that door is counted together, and one stopped there stops the door until "Let it go on". Online each sign-in is counted by itself; a new sign-in of the same registered client starts with its "Only read" and its brake.

**The door on this computer.** An AI app runs `dist/ai/server` (`src/aiServer`) over stdio. It names the 27 actions itself (made from the one list when it is bundled), and passes each call to Aven over one connection of a named pipe (`\\.\pipe\aven-<a mark of the user and folder>-<new at each opening>`; elsewhere `ai.sock` in the data folder, mode 0600). **The secret is never sent** (`shared/agent/proof.ts`): the server sends 64 signs made up for this call; Aven answers with 64 of its own and an HMAC, under the secret, of its side, the pipe's name and both; the server checks it, sends its own HMAC, and only then `{ door, app, name, input }` as one line; one line comes back. So neither side tells anything to one that does not know the secret, and what is passed on from another pipe's name is not believed. What cannot show that it is Aven is taken for nobody, and Aven is started. 5 s for that part, 1 MB a request, 16 MB an answer; anything else closes the connection unanswered. Aven writes two files into its data folder: `ai-door.json` (at each start, each switch and when it closes: whether on, how Aven is started, the pipe, which is empty while nothing listens) and `ai-key` (32 random bytes, new at each opening, gone when it closes; in no copy and no export, which all come from the library). Windows' own rights on the pipe let other people of the computer open it for reading only, and Node cannot narrow them; they learn nothing there. The pipe listens only while "On this computer" is on. Is Aven not running, the server starts the program the file names, detached and without `ELECTRON_*` and `NODE_*`, and waits 30 s. A call once sent is never sent again. The server writes nothing but the protocol to stdout and nothing of a note to stderr, and ends when stdin closes.

**`DOOR_VERSION`** (`shared/agent/door.ts`) goes into the server and the extension's version. Raise it when the pipe or an action's name or inputs change (`test/door.test.ts` holds them); an older server is then asked to be added again. A picture for an app is under 900,000 letters of base64 (`shrink.ts`): Claude's app takes no larger answer, as its users report it.

**The online door** (`agent/online/`). Its switch is off at first; off, nothing listens and there is no port open. On, it listens on 127.0.0.1 only, on a port chosen once. While it is not online only `Host: 127.0.0.1:<port>` is answered; while online only the owner's `<name>.<tailnet>.ts.net` (also `:443`), else 421. Held before anything is parsed: 1 MB for the protocol, 16 KB to register and for tokens, 4 KB for the page's form, 4 KB for an address; 10 s for a request's head, 10 s for the whole of what a stranger sends, 30 s for an app that was let in. A list of calls in one request is refused.

**`Origin`** (`known.ts`). The protocol has a wrong one refused with 403 and leaves open which is right. The page and its form: the door's own only, and the form must name it. Everything else, while online: also the sites of Claude's and Gemini's makers, in case their servers name themselves. On this computer alone: the door's own only. No answer has a CORS header, so no web page can read one, whatever its `Origin`. The site last turned away for it is held in memory and told in Settings.

**Strangers** (`http.ts`). The address stands in public lists of certificates, so they will knock. What an app of the owner's needs to go on is never "too many": the metadata, a 401 and a bad token are simply answered, which costs no more than a refusal. Counted in a minute for each address, and ten times that for all: 10 registrations, 20 pages, 30 forms. The address is Tailscale's `X-Forwarded-For`, which its proxy writes anew for every request (`ipn/ipnlocal/serve.go`); it shares out, and never lets in. For each address 10 requests, 400 in all, may wait for more of themselves; 500 connections. 20 requests to be let in are kept (3 for an address) and 60 registrations (10): room is made from the address that has most. Each signed-in app has 60 calls a minute of its own.

**Signing in.** The protected-resource and server metadata; registration by request (kept in memory until the owner says yes, 30 minutes) or by the address of a description (fetched only when the owner asks for that app's code, https only, public addresses only, 64 KB, 8 s) or an id and secret made in Settings (the secret kept as a hash; its address to send back to fixed at its first yes). PKCE with S256 only; `resource` must be this door. The page (no script; `frame-ancestors 'none'`; `form-action` itself and the app's site, since a browser holds the way back to it too) holds a secret only its browser has; the owner picks the request in Aven, by its mark, and Aven shows a code of six figures for that request alone, for two minutes, dead after five wrong. The page's `Referrer-Policy` is `same-origin`: with `no-referrer` a browser sends the form with `Origin: null`. The page and Aven show the site the yes goes to by itself, and say what Aven knows of it (`addressSays`): Claude's own address, Gemini's to be compared, or a warning where a known name or a look-alike goes elsewhere.

**Tokens** (`store.ts`). The yes is changed into an access token (1 hour) and a renewing token (30 days, changed at each use). A renewing token may come again for 60 s after its first use, three more times at the most, and each time gets tokens of its own; the first of those that is itself renewed ends the others. Used otherwise a second time, the sign-in ends. Kept as SHA-256 in `ai-online.json`, outside the library. "Disconnect" forgets an app; "Go offline" and switching off end every token; "Quit" keeps them, and at the next start Aven is online again and says so (`tellOnline`).

**Every address Aven asks because of an online app:** the app's description, at "Show its code"; and a picture's, only with "Let online apps fetch pictures" on: https, of the public web (`import/web.ts`: also after each redirect, and the address the connection is really on), 20 MB, 20 s. One left in a note for "Get it" has to be https and of the public web too. No action reaches the helper, the settings or the doors.

**The address** (`tailscale.ts`): `tailscale status --json --peers=false`, `tailscale funnel status --json` (port 443 in use by anything: Aven leaves it), then `tailscale funnel --https=443 http://127.0.0.1:<port>` in the foreground, a child of Aven, so the address closes when Aven ends, however it ends (on Windows; a child ends with its parent there). Aven never runs `--bg`, `reset`, `off`, `up` or `set`. (libuv puts every child that is not detached into a job that Windows ends with Aven.) While online, closing the window hides it (`window.ts`) and the sign by the clock stays; `--hidden`, which "Start with Windows" passes, starts so.

## The helper

Without a key, or switched off, the window shows nothing of it (`useReady`). The key lives only in `secrets.json`; the window can put one in and ask whether there is one, never get it back.

A press in the box (`src/app/note/HelperBox.tsx`) makes the words and the line that names them in one place (`helperSent.ts`), from the note as it stands. The window hands them to `ai.ask`; main adds the job's instruction and speaks to Google (`gemini.ts`) with `net.fetch`: only to `generativelanguage.googleapis.com`, the key in `x-goog-api-key`, no redirect followed, 60 s without a piece and it stops. Pieces go back as `News { about: 'ai', id, text }`. The words asked about are a range kept by the plugin `askedRange.ts`, moved with the note as it is typed in. Nothing of a note is sent before the person said that they read what Google may do with it (`ai.read` holds which wording, `WORDING` in `src/shared/ai.ts`; main checks it). Only "Insert below" and "Replace" change the note, each one step of undo (`helperPut.ts`).

Under `AVEN_PROFILE` Aven never speaks with Google: only with a server on this computer named by `AVEN_AI_URL` (`test/fixtures/aiServer.mjs`), and without one with nobody. `AVEN_TEST_LOCK` stands a test lock in for the computer's on Linux only, `AVEN_AI_SILENCE` shortens the minute; both count only with `AVEN_PROFILE`.

## Printing

The window names the notes (`print.preview`, `print.pdf`, `print.paper`); main reads them one by one from the library, which it never writes to, and hands each to the hidden page, which draws it through `noteSchema()`'s `DOMSerializer` with its own drawing for pictures, drawings, links, recordings, answers and pen strokes. No editor, no HTML from a note, no network. Choices for answers are made on the drawn page, not in the note. `printToPDF` makes the PDF; the hidden window is closed after each job. The preview is the same drawing inside the app, in CSS columns that stand for pages, so it breaks where paper breaks.

Rules of `print.css` that keep words safe: nothing with words in it is positioned (else the PDF gives them in another order), nothing hides what reaches out of it, long code wraps, a picture or drawing higher than a page is made smaller. The page's margins at the sides are 10 mm with 8 mm of padding on the paper, so that a pen's tick beside a line is not cut off. The tests read the PDF with MuPDF (`test/app/pdfKit.mjs`): a package for tests only.

## Export

Export only reads the library. Markdown (`export/markdown.ts`) uses the writer and names of the Drive copy, and decides every name before it writes, so that links between the exported notes work. All it writes is new (`wx`, `COPYFILE_EXCL`, new folders). A file is written as `<name>.part-aven` and gets its name when it is whole (`writeNew`); a folder of notes is called "… (not finished)" until then. "Everything" (`export/everything.ts`) takes a checked copy of the database into `ExportWork/<time>`, opens it as a `Library` whose pictures are the real ones (`Library(folder, { files })`), and lets the Drive copy's own writer (`Copy`) write it into a new folder. What the writer notes down (`outbox`, `copied`, a new `libraryId` if there was none) goes into the snapshot, which is removed afterwards. The result is a Drive copy, so `back/` takes it.

## Coming in

The window names no place: `import.pick` asks by the system's dialog, a drop onto the list goes through the bridge (`bringFiles`, which reads the places), and files that Windows gives Aven come by the command line. Main keeps them until the person presses "Bring in". `import.look` and `import.bring` are the same run (`bring.ts`), once without writing.

A file is only read. Each note file is read by the reading page: main puts the words under a name the page fetches (`aven://read-page/job/<id>`), and the page answers blocks. What a note names beside it (`walk.ts`, `named`) must lie under its folder or the chosen one; nothing else on the computer can be pulled in by a note, by whatever path or link; a folder "attachments" counts only beside a folder "notes". The safety copy comes before the first row, a picture's too. A reading page that breaks or hangs over one note is closed, and the next note gets a new one. Each note is new: `takeIn` writes it in one step that does not wait for the disk, every tenth step is put there beside the app, and the end of the run waits. Its `source` holds `file:<mark>` (the first half of the SHA-256 of its bytes, or of an exported note's title, text, date and files), which is how the same file is known again. Before the first write a safety copy `before-bringing-in-…` is made.

An exported-notes file is read 256 KB at a time (`xml.ts`, `enex.ts`): a resource's base64 goes straight into a part beside the library, its MD5 by which the text names it worked out as it goes. One note's text lies in memory, never the file.

Windows hands files on the command line (`given.ts`): at the start, or from a second start through `requestSingleInstanceLock`'s data. `build/installer.nsh` writes only `Software\Classes\Applications\Aven 2.exe` (with `SupportedTypes`), never a key of a kind of file.

A web page (`web.read`, `web.keep`) is fetched by `web.ts` with Node, not Chromium, so that the address checked is the one connected to: http and https, no cookies, no referrer, no private address also after each redirect, 20 s, 10 MB, also unpacked. `clip.ts` hands it to the reading page (Readability, then the cleaning of a paste) and keeps the preview until "Keep". `AVEN_WEB_URL` lets a test's server on this computer count, and only with `AVEN_PROFILE`.

## Speed that must stay

Measured with 2,000 heavy notes: the list 71 ms, a search 14 ms, saving a 59 KB note 18 ms, one letter in it 0.9 ms. If a change makes one of these more than twice as slow, it is not done.
