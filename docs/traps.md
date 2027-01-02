# Traps

Each of these cost time once. Read the part that belongs to your phase.

## In the old app, and why this one is built as it is

| What went wrong | What prevents it here |
| --- | --- |
| Pen marks slid off their words whenever the layout changed a little | Marks hang on words, pictures or a drawing box |
| Underline, alignment and indent were lost on save, because the file format had no place for them | One document format that holds everything the buttons can do |
| The sync wrote older text over newer, and a deleted note came back | `rev`, second copies, and a Drive copy that only goes one way |
| A "delete" that did nothing; an "insert row above" that inserted below; buttons that did nothing | One list of commands, and a test that presses each |
| The page zoomed by itself with the wheel | No zoom exists |
| A missing import blanked a screen although the build was green | Strict types, and tests that use the real app |
| Files of 4,500 lines that nobody could change safely | 500 lines at most |
| Text searches that took minutes on one long line | Every pattern is tried on a line of 50,000 signs and more |
| Case changes flattened bold and links; copying a note lost its comments | Change the document by steps, never by rewriting its text |

## The window's store

- An answer that was on its way can put back an older value of something just changed here. `refresh()` drops an answer that is not the newest, and never overwrites a setting changed since it was asked. Keep both rules for anything new.
- What a person types anywhere, not only in a note, must outlive leaving the page and closing the window: see `useKept` in `Home.tsx` and `beforeClosing`.

## TipTap and ProseMirror

- TipTap's `Details` either writes "open" into the note (`persist: true`) or draws it from its own class, lost when the view is made again. Ours keeps it in a plugin (`hiddenAnswer.ts`), and `DetailsContent` has no view of its own.
- TipTap's Details plugin moved a caret by asking the page whether a place is seen, before the page was drawn anew. Ask the plugin's state instead.
- `UniqueID` gives a note its ids a moment after the editor was made, also with no plugins in the state. Where a note must come out as it went in, `onCreate` is switched off (`src/old-page/sheet.ts`).
- `setContent` puts the change into the undo history: one undo would bring the previous note back. Use `openDoc`.
- An id added while someone types Hindi with an input method doubles the first letter. Blocks get their ids in `openDoc`; plugins must not touch the document while `view.composing`.
- `editor.commands.focus()` waits a frame; the next key may be lost. Use `editor.view.focus()`.
- Plugins may change a note as it opens (a last empty line). Such a change must never be saved.
- If `useEditor` gets a new options object while the pen is on, it stores "cannot be written in" for good.
- `can().toggleHeading()` says no in a bullet although the command can do it. Ask `can().clearNodes()` too.
- The ready-made `setDetails` and `toggleWrap` go wrong in lists. Use `toggleHidden` and `toggleAround` in `wrap.ts`.
- `setNodeMarkup` on a picture drops its marks unless you pass `node.marks`.
- A text change inside a node view with its own HTML must be ignored in `ignoreMutation`, or the view is made again at every press.
- In a table, a normal text selection may end in another cell. Ask `selection instanceof CellSelection`.

- Every inline decoration is a piece of the page. With 5,000 of them one change made Chromium lay out a whole 60 KB note, 75 ms. Draw those near the screen (`find.ts`).
- Blocks of a note brought in or made by a program hold no `bid` until it is written in; `openDoc` gives new ones each time. What is remembered of a block needs an id that comes out the same (`headingId`).
- Backspace or Delete beside a box chooses the whole box, unseen, and the next letter is written over all of it. Go into it instead (`besideAnswer`). TipTap's own Backspace in a visible line takes one unit of text, which is half of an emoji.
- A step that only maps the caret sets no `selectionSet`: ask for `docChanged` too, or a joined block lands in a fold out of sight.
- To show something without changing the note (a fold, a hidden answer), use a decoration and state in the plugin, never an attribute: an attribute is the note, and is saved.

## Pasting, files and pictures (phase 06)

- Prettier reformats HTML: the clipboard texts in `test/fixtures/paste/` must stay as other programs write them (`.prettierignore`).
- `UniqueID` gives new blocks their ids a moment after they are put in, as new objects: to find what was inserted, look in the transaction, not in the state.
- A press on a button outside the note takes the keys from it, and Ctrl+Z then does nothing: keep them there (`onMouseDown` with `preventDefault`).
- Two siblings with the same React `key` are both drawn, and can be drawn twice: one press then puts in two pictures.
- TipTap has an extension of its own called `paste`.
- Whatever Aven puts on the clipboard it reads back itself: a link inside a link (or anything else HTML forbids) is taken apart by the parser, and words put there for Word or Docs come into the note. Copy and paste every kind of thing and compare (`test/app/figures.mjs`).
- A web picture that arrives must go through the editor whenever it holds the note, also while the pen has it read-only: written past it, the next save makes a second copy.
- Hold the place of what comes later (a picture being written or got) in the same moment as the press. A place kept as a number while something is waited for is wrong after the next letter, and belongs to another note after the next click: a picture once took typed words with it that way.
- What puts itself into a note later waits for the end of a word that is being composed (`wordDone`), or the word's first letters are written twice.
- The browser also writes the first sign of a Hindi word twice where nothing before the caret in its line has letters: right after a picture. Whatever stands in a line without letters of its own gets a sign without width (`letter()` in `composing.ts`).
- The visible line of a hidden answer takes words only. Anything else put into it tears it from its answer (`putInVisibleLine`).
- The editor's own paste takes the HTML unless Shift is down: "Paste as plain text" from a menu must hand over the words itself (`pasteText`).
- Clipboard HTML that the main process wrote comes back on Windows as a whole page, with ends of lines round it, and the editor reads each as a line break (`unframe` in `copyOut.ts`).
- A copy event can give words and HTML only. A picture joins them a moment later, through the main process.
- A file's place on the disk is read by the bridge (`webUtils.getPathForFile`), never given to the window.

## Reading the words in pictures (phase 09)

- Left unsaid, `tesseract.js` fetches its languages from the web. `langPath` must be a folder, `workerPath` our own, and the picture handed over as bytes: a name that looks like an address is fetched.
- Under Node, `tesseract.js` 7.0.0 asks for the core that also carries the older engine, whatever it is told (`getCore` is given a yes or no where it looks for a number). `scripts/build.mjs` puts a stand-in under each such name.
- The "relaxed SIMD" core may work out other numbers on another processor. It is not shipped.
- A reader that cannot start never says so: `createWorker` neither ends nor fails. Give it a time, and count nothing against a picture until it has started.
- `nativeImage` works in the main process and nowhere lighter: a `utilityProcess` has none. Making a picture of 27 million dots smaller held the main process for 0.6 s, and 60 million for 0.9 s. A hidden window does it instead.
- electron-builder takes `dist/ocr/node_modules` along although `!node_modules/**` is said, and leaves out its type files. Everything the reader loads must be in `dist/ocr`: in the project it would be found in `node_modules` and hide that.
- What held the main process on Windows while slides were read was neither the reader nor its start: it was `COMMIT`, waiting for the disk (0 ms of computing in 230). Do not guess: `watchHolds` and `tellHolds` (`test/app/holds.mjs`) name the work.
- The reader is as sure of a wrong Hindi number ("3" for "३", "oly" for "०७") as of any word, so its sureness tells nothing. Read in Hindi alone it knows them, but there "vs" is "४५" and "go" is "६०": letters that may be a word are never replaced.
- GitHub's machines stand untouched, so whatever waits for an idle computer starts in the middle of a test. `startApp` says somebody is there.

## The pen and the drawing box (phase 07)

- ProseMirror's own Backspace after a block with no words in it (a box, an atom) **deletes that block** if the line has words. Anything of that kind needs its own keys (`drawingKeys.ts`), tried with Ctrl and Shift too.
- With such a block chosen, a letter, Shift+Enter, a paste or an Insert command replaces it. Each has to go after it.
- A note that begins with such a block opened with it chosen, unseen (`openDoc` puts the caret in words now). A press on a node that is chosen already lets it go again, unless `handleClickOn` says otherwise.
- "Chosen" is not "seen": a box inside a fold can be chosen by the arrows. `folding.ts` opens the fold for a choice at its edge too.
- An input method changes the caret before `compositionstart` can be answered. What must happen first belongs to the key before it (`keyCode` 229), which Windows sends and `imeSetComposition` of a test does not.
- Two changes for one press (a box, then its stroke) is one step of undo only if the second change carries `appendedTransaction` and `UndoSteps` is told with `joined`.
- A pointer event made by the test for the other end of a pen has no capture: `setPointerCapture` throws, and is caught.

- Whatever is written in one press of the pen or the eraser, in however many changes, is one undo: the later ones carry `appendedTransaction` and `joined` (`rubbed` in `sheet.ts`).
- A line that is being drawn over a drawing made the browser paint the whole drawing again with every move. The sheet's SVG has a layer of its own (`will-change`). The time of the handler does not show it: look at the frames (`penFrames.mjs`).
- A node view that throws keeps the whole note from opening. What is read from an attribute there must bear anything (`readable`, `heightOf` in `box.ts`).

## The Drive copy (phase 10)

- On Windows "polity" and "Polity" are one file. A new name that differs only so must not be written first and the old one moved after: that moves the new file.
- `mkdir` with `recursive` makes the whole path again when a drive has gone. Make one folder at a time, from the copy's own on.
- A read of a file that is only in the cloud can hang, and each hanging read holds one of the four threads that all files of the app share. `RealDisk` gives up waiting and begins nothing new until it came back.
- A file that says whose the folder is may never be away, not for a moment: `about.json` is never moved to the trash.
- A setting that the copy writes about itself must not count as a change, or the copy never comes to an end (`NOT_COPIED`).
- Notes typed in while a round goes on belong to the next round. Else a round never ends while one types.
- Many small writes that do not wait for the disk still do so whenever SQLite's journal is full (every 4 MB), 0.2 s each time on GitHub's Windows. A first copy filled it 20 times.
- What is written without waiting for the disk (`lightTx`) can be gone after a power cut, while files written after it are there. If such a row says "this file is mine", have it on the disk before the file gets its name: `onDisk`. `test/drivePower.test.ts` cuts the power after each file.
- Syncing SQLite's journal from beside (`open(…-wal).sync()`) holds nobody up and takes much of the waiting out of the next save: on GitHub's Windows from 0.1 to 0.8 s to about 0.02 in a small program, to 0.13 in the whole app. Never open `library.db` itself so: on Linux closing it lets go of SQLite's locks.
- Never put the journal into the library from a second connection. SQLite before 3.51.3 could damage a file by it, and one connection cannot meet such a fault.
- Mending from a safety copy also brings back what Aven knew of the Drive copy on that day. Rows that describe something outside the library are not to be believed then.
- Markdown is read differently by each program. `test/fixtures/readMarkdown.ts` reads what was written with a parser that knows nothing of Aven. It found: a note that begins with `---` is taken for a head; `!` before a link makes a picture of it; an address swallows a link right behind it; "7." under a line of words is no list.
- "Read the open note anew" after others came in loses letters that are typed while it is read, and the caret. `useOpenNote` keeps the note in the editor where the library holds no other words of it. Only the last second of a long test showed it.
- The setting `drive` stands in `library-copy.db` too: brought back as it is, the copy would be on at once on the new computer, in a folder that may be another's (`NOT_COPIED`).
- `INSERT OR IGNORE` of an older text at a moment that has one already loses it without a word. Use `keepAt`.
- `DELETE FROM find WHERE noteId = ?` reads the whole search index. For a note that was put in a moment ago it is left out (`fresh`).
- A test's `page.locator(…)` belongs to one start of the app. After a new start it says that the page is closed.
- `<b>` and `**` are not the same to a reader: `**Q1.**x` shows its stars.

## React and the window

- A `querySelector` with two selectors answers the first in the page, not the first named: ask twice.
- Anything that hears keys must pass over `isComposing`: a dialog's own Tab (`useDialog`) once took the caret out of a field while a Hindi word was being composed.

- A field inside something with `visibility: hidden` cannot take the caret. Use `opacity: 0`.
- A menu that takes the focus loses the chosen words. `Popover` prevents it; do not build another.
- A layer that opens must be in `useLayer`, or Escape closes the wrong thing.
- Tips inside a box with `overflow: hidden` are cut off. `Tips.tsx` draws them above everything.

## Electron

- `protocol.registerSchemesAsPrivileged` counts once. All schemes (`aven`, and `app` for the old library's reader) go into the one call in `main.ts`; a second call takes the first away.
- Chromium fetches a spelling list as soon as a session exists. `session-created` in `main.ts` stops it for every session. Leave it there.
- Windows holds the files of a session for a while after its page has gone. `rm` with many retries then takes half a minute or more: never let a person wait for tidying up.
- A hidden window counts: while one is open, closing the main window does not end the app. `main.ts` quits by itself then.
- `session.fromPath` keeps what it once opened by its path. The reader of old notes takes a new folder each time.
- Chromium opens a database whose newest `.log` file is missing, or cut off at its end, as if it were whole. `profile.ts` refuses the first; the second cannot be seen.
- `capturePage` of a hidden window may answer with the picture before the last change, and no bigger than the screen. A window with `offscreen` and `Page.captureScreenshot` draws first, at any size. On a window that is only hidden that call never answers.
- `app.setPath('userData', …)` must run before the app is ready.
- An unpackaged app has the name of `package.json`, a packaged one that of the installer. The data folder is therefore set by hand.
- The installer's folder comes from `name` in `package.json`, on Windows without regard to capitals. The old app has `Aven`; this one must never be called `aven`.
- `webContents.setZoomFactor` changes px everywhere: measure with `getBoundingClientRect`, never with window sizes kept from before.

## SQLite

- `node:sqlite` works at once and blocks. A question that takes 100 ms stops the whole app for 100 ms.
- `writeSync` on a disk that is nearly full writes a part and reports no error. Files are written with `writeWhole` (`whole.ts`), and what could not be finished is removed: it takes the room the next save needs.
- While a save waits for a held file the whole window stands still, typing too. So `busy_timeout` stays at 1 s.
- One `BEGIN` inside another fails. Use `tx`, which joins an open one.
- A file copied while the database is open may be broken. Use `backup()` or `VACUUM INTO`.
- `VACUUM INTO` puts the tables on other pages than `backup()` does. A list of tables from such a copy, lent to a damaged file, reads one table's rows as another's (`lend.ts` holds each list against the file first).
- `a = ? OR (a > ? AND a < ?)` reads every row of the table. One stretch of the key and a filter took 0.14 s in place of 6.
- FTS5 forgets Hindi vowel signs unless `categories` names them (`schema.ts`). After a change there, make `find` new from all notes.

## Hindi and Indian keyboards

- Ctrl+Alt is AltGr: it types ₹ and signs.
- **The browser lets no caret stand between a halant and the letter after it.** For it ज्सं is one sign, in a note and in every field. "राज्य" composed before "संविधान" lost "सं"; typed key by key its "य" went behind it, and Backspace then took letters of the next word. In a note a sign without width stands there while a word is composed, and keys at such a place are done by Aven (`hindiKeys.ts`); in fields the letters are put back (`hindiFields.ts`). A new way of writing needs both, and a line in `hindiWords.mjs`. `Intl.Segmenter` knows most such places, not a vowel after a halant: ask `joined` in `clusters.ts`.
- A change of the page can be made in `compositionstart`: the browser writes the word after it. It then needs a place of its own there, or it writes the first sign twice: `setStoredMarks` makes one.
- A piece of a link that ends at the caret: the browser writes behind the link, not in it.
- Compare text after `normalize('NFC')`. Letters are not the same as code units: cut words with `Intl.Segmenter`, not with `slice`.
- A joiner (U+200D, U+200C) inside a Hindi word ends the word for FTS5. Both sides are compared without them (`joiners.ts`); a joiner after a figure counts too, one inside an emoji does not. A test of search that compares with a library that never had joiners finds such faults at once.
- `\b` and `\w` in patterns know only English. Use `[\p{L}\p{M}\p{N}]` with `u`.

## GitHub and cloud sessions

- A session starts from `main` with only the newest commits. Work on a branch is invisible to it until it asks: `npm run where`.
- The logs, pictures and installers of a run lie on servers a cloud session may not reach. (The log of one job came with `gh api repos/{owner}/{repo}/actions/jobs/{id}/logs` in the review of phase 06.) `gh run list` and `gh run watch` work; for the rest there is the branch `windows-results`.
- "Run workflow" can be pressed only for a workflow that is on `main`.
- GitHub refuses a commit with a file over 100 MB, so an installer never goes into one.

## Testing

- Electron 45's clipboard in the main process answers later: `await clipboard.readText()`. There is no `readHTML`: `read()` gives items with `getType('text/html')`.

- On Windows Playwright starts the app through a shell: `app.process().kill()` ends the shell, and Aven goes on. Ask the app for `process.pid`, kill that, and see that it is gone.
- All app tests share one screen. When any window opens or closes, the window below gets a real mouse event, and what `hover()` held is let go. A test that rests the pointer somewhere runs alone (`trash` in `all.mjs`).
- Playwright tells every page that it has the focus, always. What Aven does when another window takes it is not tested unless `realFocus(page)` (`app.mjs`) is called: a name being typed was kept half done, and no test saw it.
- `blur` also comes when another window takes the focus. The field still is `document.activeElement` then (`onlyWindowLeft.ts`).
- A pointer moved by Playwright loses its drag and its tip at one move of the real mouse, which says "no button is down". Only `hand.mjs` moves the real one.
- When another window takes the focus, the browser ends the word that is being composed, in any field, and what comes after begins a new one: "रा" and "राज" become "राराज". A test that composes runs alone (`hindi` in `all.mjs`).
- GitHub's Windows disk needs 7 ms for one write, and stands still for up to a second now and then. A test that is stopped by its time while a safety copy is being made leaves the copy's file open: removing its folder then tries for 23 s and fails with `EPERM`. The time that is shown is mostly that (`vitest.config.ts`).
- The quick tests run side by side on one disk, and GitHub's Windows has a slow one. A test that writes without a pause makes others pass their 5 s. Fill a big library in one `tx` or with `PRAGMA synchronous = OFF`, where the test does not ask about the disk.
- A system may give a letter of its own for "Segoe UI": the cloud machines give Inter, 6 % wider, whatever else is installed. Old pages then break their lines at other words. Never believe a name of letters: measure a sentence in the page (`lettersOf` in `oldFonts.mjs`).
- Strokes that a program draws are too good. A bar chosen with them was sure of pages with 10 of 100 wrong once the strokes were as uneven as a hand's (`oldHand.ts`).
- A click and a second click at the same place within half a second choose a word, and keys pressed at once after them act on the old selection. To put the caret somewhere use `kit.caret(from, to)` (`pasteKit.mjs`).
- A time limit on a machine whose disk stands still now and then: do it three times, each with something new, and look at the fastest and the middle one (`paste.mjs`). What is slow in Aven is slow every time.
- The clipboard is one for the whole machine. A test that reads it empties it first, or it finds what another part left.
- A green build proves little. Start the app and press the thing.
- On Windows `Comments.tsx` and `comments.ts` are one name for an import: the build fails there although Linux is green (`test/names.test.ts`).
- A list read from the library arrives a moment after its box opens. Until then show nothing, not "none yet", and a test waits for the rows.
- Give the app 60 ms after a key before looking; 400 ms and more before looking into the library.
- Tests use made-up notes and a folder of their own. If a test needs `Aven 2` or `Aven` in `%APPDATA%`, it is wrong. The one exception is `test/app/installed.mjs`: it has to prove what happens in the true folders, so it runs only on GitHub's Windows machine and stops if one of them is there already.
- A new note puts the caret on its page. A test that types a title must wait for that first, or the title lands in the note.
- A program started from Git's bash on Windows may pass over the rights of files. Tests with `icacls` start from PowerShell.
- `setZoomFactor` in a test lasts only until the app sets its own size again (choosing a theme does). For pictures at 150 % press the app's size buttons.

## Recording (phase 12)

- A recording of `MediaRecorder` does not say how long it is (`duration` is `Infinity`) until the player was sent to `1e10` once. Its file has no index either: give the player ranges of bytes (`serve.ts`), or it cannot jump.
- The player keeps what an address once gave, also a 404 with `no-store`. A file that is back needs another address (`?1`).
- `net.fetch` of a `file:` address does not answer a `Range`.
- Extensions of library files come from `EXT` in `notes.ts`. A kind added there later moves where the files of that kind are looked for: those brought in before lie as `.bin`.
- `window.aven.onNews` has one hearer: a second call takes the first away. New kinds of news go through `app.ts`.
- `getUserMedia` for the screen's sound alone (`chromeMediaSource: 'desktop'` with no video) does not fail: Chromium ends the page.
- An arrow key at the end of a table cell leaves the cell.
- `powerSaveBlocker`: use `prevent-display-sleep`. On a laptop with Modern Standby that runs on its battery Windows ends the requests behind `prevent-app-suspension` five minutes after the time to sleep has come (Microsoft, `PowerSetRequest`).
- `systemPreferences.getMediaAccessStatus('microphone')` may say 'denied' where sound can be had (GitHub's Windows). Never refuse to record on its word alone.

## Files in and out (phase 13)

- XML that is broken: never look for the end of a tag from each `<` to the end of what is there. 300 KB of `<a "` held the main process for 17 s. One look at each sign (`xml.ts`).
- `path.dirname('E:\\note.md')` ends with a `\`: `file.startsWith(folder + path.sep)` is false for all that lies at the top of a USB stick. Use `liesIn`.
- On Windows a list of a folder (`readdir`, `withFileTypes`) calls every file with a reparse point a symbolic link, also one that OneDrive keeps in the cloud. Only `lstat` knows a real link.
- Many phones' networks speak only IPv6 and give a site without it as `64:ff9b::` and its IPv4 address. That is the public web, if the address inside is.
- `rename` in Node writes over a file that is there. To give a file a name that must be free, take the name with an empty file (`wx`) first.
- Windows counts the computing of a thread in steps of 16 ms, so it can say more than the time that passed (`holds.mjs`).

## AI apps (phase 13b)

- A pipe's name is no proof of who listens. Any program on Windows can list the pipes and take a name that is free, and Node gives a pipe Windows' own rights: no narrower ones, and no refusal of other computers. Whoever connects proves the secret first and is proved to; the secret itself is never sent.
- Two blocks may say the same. To find "the block that was changed" by its words takes out the owner's own line of the same words. Go by the id.
- A window that comes to the front takes the keys the person is typing elsewhere. Let nothing in it have the focus first.
- What is sent to a page that is not loaded yet is lost without a word (`webContents.send`). The bridge keeps the question until the page can answer (`preload.ts`).
- One transaction for each row waits for the disk for each row: 2 ms on a laptop, 60 on GitHub's Windows. Work that can be made again goes through `waitOnce`.
- A limit that all strangers share is a stranger's weapon: whoever uses it up shuts the owner's apps out. Answer what costs nothing, and count the rest for each address. Then see that the counting itself leaves nothing behind for what it refused: going over a list of all who knocked held Aven 63 ms.
- `Referrer-Policy: no-referrer` on a page makes the browser send its form with `Origin: null`. With `same-origin` it names the page's site, and still tells no other site.
- `timingSafeEqual` throws where the bytes are not as many. Two texts of as many letters may differ in bytes: six Hindi figures against six others.
- An answer of 401 after the work is done makes an app renew its token and do the work again.
- A stand-in of tests read when a file is loaded (`const DEV = process.env…`) is read before anything can decide that it does not count. Read it where it is used.
- A menu of the mouse may open while the keys are in no field at all. A line of it that changes the note gives them back first (`editor.view.focus()`), or Ctrl+Z goes nowhere. What it changes is chosen first: undo goes back to where the caret was, and takes the page there. `menus.mjs` presses every line.
- An id made from words is good only as long as nothing changes those words unseen: see `withHeadingIds`.
- What was asked of the disk or a dialog comes back to another moment: other words are typed, other words are chosen, another note is open. Hold the place first (`later`, `insertAsked`), never put it "at the caret" when it comes. A file once wrote over words chosen in a note that was opened meanwhile.
