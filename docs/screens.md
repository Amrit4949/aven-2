# The screens

What each one has, and what every control does. *In italics: comes with the phase in brackets.* Pictures of how it looks today are in `docs/pictures/`.

## Window

Title bar (40 px): the mark, back, forward, room to drag, the Windows buttons. Below it up to three columns.

| Window width | Sidebar | List | Note |
| --- | --- | --- | --- |
| from 1160 | 248 | 320 | the rest |
| 900 to 1159 | a little narrower | a little narrower | the rest |
| under 900 | sidebar and list together, or the note alone | | the note's first button leads back to the list |

## Sidebar

Search (opens the box, `Ctrl+K`), New note. Home, Notes, Tasks, and Clips when there are any. Then Pinned, Notebooks by space (with a count each; the Inbox is first) and Tags, one inside the other, and Searches (the saved ones). At the foot Settings and ⋯ for the sidebar's own menu.

- A notebook's menu also has "Print or save as PDF" (all its notes, in the order of the list) and "Export as Markdown" (the Inbox too).
- A press opens the place; on a space it shows all its notes. The name of a section folds it, and that is remembered. The + makes a notebook, whose name is typed in its row.
- Right press, the menu key, or the ⋯ that shows on hover. A notebook: new note here, rename, move to a space, move up or down, delete (its notes go to the Inbox). The Inbox: new note, print, export. A space: new notebook here, rename, move up or down, delete (its notebooks stay). A tag: rename (also the tags inside it; two of one name become one), delete (the tags inside it stay). A saved search: rename, move up or down, delete (its notes stay).
- A section title: move up or down, hide, and which are shown. New notebook and new space are in the menu of the Notebooks title and of the sidebar itself.
- Drag notes onto a notebook (they move) or a tag (they get it). Drag a notebook between two others, or onto a space. Drag sections among each other. Escape leaves everything as it was.
- Each of these says what it did, with Undo for 6 seconds. After that, until Aven is closed: Ctrl+Z in the list or the sidebar, or Undo in the ⋯ menu at the foot, which says what it would take back. Pressed again it takes back the step before.

## List

Name of the place, number of notes, filter, sort, new note here. A row: notebook (when the place mixes several) and time, name in bold, two lines of words, a small picture. Pinned notes first. 200 rows, and 200 more as the end comes near.

A list made by a search ("Show all in the list", or a saved search) marks the found words in each row. With typed words the best matches stand first (title, then the note's words, then tags and pictures), so Sort is greyed; there is no "new note here".

- **Filter**: a field that knows the words of the search; Escape empties it, then closes it.
- **Several**: Ctrl+press adds one, Shift+press or Shift and the arrows a row of them, Ctrl+A all of the list. A bar takes the head's place: how many, move, tag, pin, trash, close. In a very narrow list these stand behind ⋯.
- **Right press** or the menu key: open, pin, move to, add tag, duplicate, move to trash. In the trash: restore.
- **Keys**: ↑ ↓ from note to note (it opens a moment after the last press), Home, End, Enter goes into the note, Delete moves to the trash.
- **Width**: drag the right edge (in a wide window), 280 to 400; two presses set 320; ← → when it has the focus.

## Note

| Part | From left to right |
| --- | --- |
| Top | list on or off, full screen, notebook (press to move the note), name, pinned, ⋯ |
| Tools | Insert, undo, redo, kind of text, letter size, B I U S, highlight and its colours, key term, x² x₂, bullets, numbers, to-do, link, hidden answer, show all, quote, code; More (with Tidy up) always; Draw stands at the end. When the row is narrow, undo leaves it first, then letter size, x² x₂, quote and code; B I U S, highlight, bullets and the kind of text stay longest |
| Page | title, then the note |
| Foot | tags, add tag, how many words ("132 of 1,240 words" while some are chosen), whether it is saved |

- **⋯ Actions**: pin, duplicate, find in this note, copy a link, fold all, open all, history, outline, comments, answer tables, hide or show pen marks and clear them (only where there are any), print or save as PDF (`Ctrl+P`), export as Markdown, move to trash. **Appearance**: text size, letter spacing, room between blocks, width, paper, font, of this note.
- **Room between blocks** (Appearance): "Usual" or "More". "More" sets paragraphs, lists, headings, tables and pictures further apart; the lines themselves are as they are. Print and PDF follow it.
- **New notes** start at 17 px with "More" room, unless Settings, Writing says otherwise; both are written into the note. A note made before keeps its look: a note that says no size is drawn at 16 px, and one that says no room has the usual. Notes that come in (files, web pages, the old Aven, AI apps) are not given either.
- **Letter spacing** (Appearance): "Usual", then wider by 2, 4, 6 or 8 % of the letter size, with − and +. It reaches words, headings, lists, cells, callouts and hidden answers; code keeps its own. Hindi is never spaced, so its letters stay joined. Print and PDF use it. A Hindi word typed with a phonetic keyboard right after English words is spaced only until it is committed.
- **Outline** (⋯): the headings as a list; a press goes there and opens its folds for this visit. Beside each, "Copy link to this heading".
- **Date** (Insert): today as words, "22 December 2026".
- **Folding** (the arrow left of a heading, `Ctrl+.`, "Fold all headings", "Open all headings") is remembered, apart from the note: it changes neither its words nor its time.
- **Hidden answers**: all are closed when a note opens, a new one is open. The arrow opens and closes one; "Show or hide all answers" (`Ctrl+Shift+A`, the eye beside Hidden answer, lit while all are shown) all of them, also while the focus is still in the list. None of this changes the note. An undo or anything else that writes into a closed one opens it. ⋯ offers "Turn answer tables into hidden answers (n)" while there are tables of one cell that begin with Answer, Ans, Explanation or उत्तर: the line before becomes the visible line if it ends with a question mark or is an option line, else "Answer"; one undo.
- **Find** (`Ctrl+F`, or ⋯): a bar over the top right of the page. "3 of 12", Enter and Shift+Enter go on and back, "Aa" minds capitals, Escape closes and leaves the caret at the hit. `Ctrl+H` or its arrow adds "Replace with": Replace, or All (one undo). A fold or a hidden answer that hides a hit opens until the note is left; the note is not changed by it. A note in the trash is searched and not written.
- **Web links** (the button over chosen words, Insert, `Ctrl+Shift+L`, or typed and pasted addresses): the pointer is the hand, and a tip says where it goes ("Open example.org/page in the browser", a long address shortened in the middle; "Write a mail to …"). A press opens it in the browser, in a heading as anywhere, also in a note in the trash. Ctrl, Shift or a drag choose words, the caret goes in by the arrows, and with the pen on nothing opens. Only http, https and mailto are ever opened; for another kind the tip says "This address cannot be opened". The link box has "Open" beside Change and Remove.
- **Links**: `[[` offers eight notes by what is typed, then "New note “…”"; Enter or Tab puts the link in. A whole title and `]]` does too. A link shows the note's name of today; in the trash it is grey and says so. A press opens it, at its heading if it names one.
- **Links to a heading**: "Copy link to this heading" stands in the right-press menu of a heading, by the menu key in one, on each row of the Outline, and on a small button at the end of a heading line while the pointer is over it (not in the trash). Pasted into any note it is a link "Note › Heading", with both as they are today. A press opens the note with that heading just under the bars, by a short smooth scroll (at once where Windows asks for less motion); folds that hide it open for this visit, its own too, and where the note ends too soon, room is made under it on the screen only. Back returns to where the press was made. In the same note it only scrolls. It is the same heading renamed, folded, moved, or cut and pasted; gone, the link is grey and a press opens the note at its top. A press, and what it opens, write nothing.
- **Comments** (`Ctrl+Shift+M`, or the button over chosen words; Ctrl+A chooses all of them): a small box beside them; Enter or Save. The words get a dotted line; a press shows the comment with Edit and Done. A done one has no line. What was typed is kept however the box goes (a press elsewhere, another note, closing Aven); only Escape throws it away. ⋯, Comments lists all of the note, also done ones and those whose words are gone, with the words as they were, and "Go to words". In the trash they are only read.
- **Linked from**: under the note, folded with its number: each note that points here, with the words round the link. Nothing when there are none.
- **Over chosen words**: B I U S, highlight, key term, size, x² x₂, link; comment; ask the helper (only with a key and switched on); ⋯ with Make a task.
- **Insert**: picture, video, file, table, drawing, hidden answer, callout, to-do, code block, divider, contents, link; date, recording.
- **Contents** (Insert): a list of the note's headings, after the line the caret is in, kept up to date as they change. Only headings at the top of the note are listed (the ones that can fold). Its ⋯ (on hover) and a right press: "Shown as" Numbers, Bullets or Folds (each Large heading's line folds away the lines under it; which are open is not kept); "Down to" Large, Medium or Small headings; a ground colour (the cell colours) and a letter colour, or none; "Delete contents list". Each change is one undo step. A press on a line goes to that heading as a link to it does, and Back returns. With the list chosen, the menu key lists its lines too; what is typed goes after it. With no headings it says in grey that they will be listed here. Printed and in PDF as shown, every line open; in Markdown a list of the headings; to other programs its lines; to AI apps "a contents list", which they may move or take out but not write over. The pen ties no stroke to its lines.
- **Table**: a + between any two rows or columns; the grips open a menu: insert, move, colour, fit to words, same widths, header, merge, delete. The column menu also has "Let it be wider than the page" (each column as wide as its words want, at most 40 em) and "Fit to the page". "Cell colour" (right press in a cell, or the menu key) gives the cell at the caret, or all the chosen cells, one of the seven colours or none, in one step of undo. Drag a line to change widths.
- **A table wider than the page**: made so by "Let it be wider than the page", or by dragging its right edge past the page's edge; at most five pages wide. It scrolls sideways in its own frame, with a thin bar under it and a shade where more lies; the page never scrolls sideways. `Shift`+wheel and a sideways swipe move the frame, the wheel alone moves the page. The caret, Find and a search bring the cell into sight; the grips and "+" stay on the part in sight. A column added makes it wider, one deleted narrower. "Fit to the page" brings it back. Each is one step of undo. Printed and in PDF it is fitted to the paper. An old table stays as it was.
- **Picture**: drag its corner, or press it for its tools: 25, 50, 75, 100 %, caption, look at it large, draw on it, copy, copy text, save as, Delete. An old drawing also offers Edit drawing: it becomes a drawing box with its strokes, one undo makes it a picture again. A right press offers the same. `Ctrl+C` on a chosen picture gives the picture itself too. The caption is typed under the picture; Enter or Escape leaves it. Press twice to see it large: the whole window, the wheel zooms at the pointer, drag to move, ← → to the other pictures, Copy text, Escape back.
- **Copy text** (the picture's bar, right press and large view): the words read in it go to the clipboard and into a box, "Words in this picture", to be looked at and corrected; if it was not read yet it is read now, with a small wheel. What is typed there is kept by Done, a press elsewhere or closing Aven, and nothing reads over it; Escape throws it away. Greyed for an old drawing: handwriting cannot be read.
- **Web picture**: a small chip "Picture from example.org. Get it". Nothing is fetched without a press; got, it is kept in the library and its address stays in the note. If it cannot be got, the chip says why, also the next time, with "Try again". With two or more, a line above the note: "Get all" (leaves out what is under 32 px high or wide) and "Remove all chips".
- **Video** (Insert, Video, or a file dropped or pasted): mp4, webm, or mov where the window can play it; one it cannot play, or another kind, is a file chip as before. Over 200 MB it is not taken, and Aven says so with its size. The player: its first picture (a press plays and pauses), play, a line to jump on, the time, the speed (1, 1.25, 1.5, 2), sound (and how loud, where there is room), and full screen (also by two presses on the picture; Esc leaves it). Either edge makes it narrower or wider, one step of undo. One thing plays at a time, recordings included; playing writes nothing. A right press or the menu key: play, 10 seconds back or on, speed, sound, full screen, width 25, 50, 75, 100 % or its own, open a copy, save as, Delete. With the video chosen, Enter or Tab takes the keys into the player, Esc gives them back. A file that cannot play says so, with "Open". A video on the web stays a link.
- **Recording** (Insert, Recording): a strip at the foot with a red dot, the time, how loud, the note it belongs to (a press goes there), Pause, Stop and "Throw away", which asks in the strip itself. It never takes the keys, and stays when another note or page is opened. Stop puts the recording where the caret was when it began, or at the end of the note if that note was left and the place cannot be told; the caret stays. Closing Aven stops and keeps it; so do sleep, a full disk and a microphone that is pulled out, and the strip then says which. The screen stays on meanwhile, and Windows' microphone sign stays too while it is paused, which the tip of Pause says. One at a time: Insert, Recording is greyed meanwhile. After a stop in the middle (a crash, a power cut) the next start puts what was on the disk into its note and says so.
- **The player**: play or pause, its name, a line to jump on, where it is and how long it is, the speed (1×, 1.25×, 1.5×, 2×), ⋯ with Rename, Save as, Delete. One plays at a time. Playing changes nothing. A file that cannot be played says so, and one that is missing says "Not on this computer".
- **File**: a chip with its name and size. A press opens a copy of it (from the folder "Opened", emptied at each start); right press: open, save as, delete. A program or script is only saved.
- **Pasting** (`Ctrl+V`, or dropping): from Aven as it was; a page from the web, Word, Excel, a chat or a mail with its headings, lists, tables, bold and highlights; a screenshot or picture file as a picture (a grey box holds its place; into the visible line of a hidden answer only words go, a picture stands above it); other files as chips; Markdown read as such, and any words with the old Aven's signs for a look (`**bold**`, `~~struck~~`, `==highlight==`, `=={green}…==`, `x^^2^^`, `*italic*`, `_italic_`, `` `code` ``), also a single line: signs that stand round words, so that "a == b" and "2**3" stay as typed; else a line each. A coloured ground comes as the nearest of the five highlights; a cream or sepia page behind the words does not. `Ctrl+Shift+V` is the words as they stand: no sign is read and no address becomes a link. Text that a PDF broke is tidied by itself, with "Undo" in the toast (Settings, Writing).
- **Copying** between notes keeps every look exactly. For Word, Docs and mail the looks go along as styles (bold as bold, each highlight as a ground on its words); as plain text, bullets are "-" and table cells are set apart by tabs.
- **Right press in the words**: Cut, Copy, Paste, Paste as plain text; on a web link "Open link" and "Copy address" above them (the menu key too, with the caret in the link). With words chosen also Make a task; in a table also "Cell colour" and the menus of the row and of the column, which the grips open for the mouse. It goes by what is pressed: the caret goes there unless the press is on chosen words or cells.
- **The menu key** (or Shift+F10) does the same at the caret. On a chosen picture, drawing box, file or recording it opens that thing's own menu, with the keys in it; a recording's then also plays and pauses. `Ctrl+Shift+Enter` ticks the to-do at the caret, since Tab sets the line further in.
- **Draw**: pen, highlighter, eraser, colours, three thicknesses, smart lines, hide pen marks, clear pen marks, undo, redo, Done. A line under words becomes an underline; through them, strikes them; the highlighter marks; a loop becomes a ring. Anything else stays as drawn, on the nearest word or on the picture under it. The other end of the pen rubs out while it is turned. With Shift a straight line, level or upright when it nearly is. A press without moving makes a dot.
- **Finger and palm**: once a real pen was used, a finger never draws, it scrolls; a hand resting while the pen is near, or just after, does nothing.
- **Drawing box**: a stroke that begins more than 3 em from any word (and says nothing about words), or in an empty note, makes a box below the block above it, as does Insert, Drawing. A stroke that begins in a box stays in it; near the lower edge the box grows, and the edge can be dragged, not above the lowest stroke. With the pen off a press chooses the box, two presses switch the pen on in it. Its bar, and the right button also while the pen is on: blank, ruled or grid paper; copy as picture; save as picture; and last, in red and in words, clear and delete. At 2,000 strokes it says so and offers a new box. Backspace or Delete beside a box chooses it first and takes no words; with a box chosen, typing or pasting goes into a line after it.
- **Hide pen marks** (the pen's bar, ⋯): underlines from the pen, rings, ticks and drawings on words and pictures are not drawn until the note is opened again, or "Show"; highlights, struck words and drawing boxes stay. The foot says so. While hidden the pen and the eraser change nothing outside boxes. **Clear pen marks** takes the same ones off, in one undo step.
- **Heading**: the little arrow left of it folds its part.

## The helper

Only with a key kept and the helper switched on; else nothing of it is shown but its group in Settings.

- **Opening**: the button over chosen words, ⋯ of the note ("Ask about the chosen words" or "Ask about this note"), `Ctrl+J`, or "Read with the helper" on a picture. A box, 460 px wide, under the words (above them where there is no room), for the whole note at the top of its page. The words asked about stay lit. It closes with its button, Escape, another note, or a dialog.
- **The first time** the box holds only what Google may do with what is sent, "Read at Google" and "I have read this" (also in Settings, AI helper). Until that was pressed once nothing of a note is sent, whatever asks for it. When the wording changes it is shown once more.
- **Its foot** says exactly what is sent: "Sent to Google: the 84 chosen words", "this whole note, 1,240 words, and its title, without its 3 hidden answers", "this picture", and "and your question" while the field has one. Never sent: comments, pen marks, colours of letters, web addresses, names of files, drawings, pictures (their captions are words), what a camera wrote beside a photo (place, time, telephone), hidden parts of answers that are closed (of the whole note: every hidden part).
- **Jobs**: Explain, Shorten, Make points, Translate, Correct, Make questions (5, 10 or 20; Prelims or Mains); a field for a question of one's own, whose words go along with any job. For a picture: Read the picture.
- **The answer** grows in the box, drawn as a note draws it, its hidden answers open. The keys stay where they are. "Stop" ends it; a new press ends the one before.
- **Then**: Insert below (one undo takes it out), Replace (only Shorten, Translate, Correct; greyed with a reason where an answer cannot carry what is there, or the words changed, or the answer is not whole), Copy, Again, Close. For a picture also "Keep as the picture's words", greyed where the owner typed them.
- **Trouble** is said in words: no internet, the key not accepted, used up (with the time to wait), refused for its content, too long, the model gone (the list is offered), nothing for a minute.
- **Settings, AI helper**: the switch; the key (put in, change, forget, or take the old Aven's); where the computer cannot lock a key, that is said and none is kept; the model, from Google's list; the language of answers; "Try it"; what Google's terms say about what is sent, and a button that opens them.

## AI apps

Claude, Gemini and other AI apps may find, read, make, change and delete notes once switched on (Settings, AI apps): on this computer, and online through the owner's own address. Both switches are off at first, and off, every action answers "AI apps are off in Aven's Settings". What an app reads goes to its company, said in plain words.

- **A change of the open note** waits until nothing was typed in it for two seconds (after 20 s it is refused), comes as one step that `Ctrl+Z` takes back, and leaves the caret where it was. An app that read the note before the owner typed has to read it again.
- **Every change** goes into History first, as "Before Claude changed it" (the name the app gives).
- **What AI apps did**: each change with the app, what, the note (a press opens it), when, and "Undo". "Undo" takes back exactly what that change did; what was written since stays, and it says so. A note an app made goes into the trash, with a word if somebody wrote in it since.
- **A brake**: an app that puts more than 20 notes into the trash, changes more than 100, or makes more than 300, within an hour is stopped until "Let it go on". On this computer all apps are counted together, as an app may give any name, and while one is stopped no app gets in.
- **"Take back all since"** under a change (pressed twice) takes back it and every later change of that app.
- **`show_note`** brings Aven's window to the front with nothing in it chosen, so that keys meant for the other app go into no note.
- **Comments** by an app begin with its name.
- **Add to Claude's desktop app**: puts `Aven.mcpb` into Downloads (never over a file there: "Aven (2).mcpb") and opens it; says where to get Claude's desktop app if nothing opens it, and how to take Aven out of Claude's app.
- **Other apps**: the lines to add to the settings of an app that starts the server itself, and "Copy these lines".

**Online** (its own switch): "Go online" shows the address `https://….ts.net/mcp` with "Copy address"; "Go offline" closes it and ends every app's sign-in. Without Tailscale, signed in to it, or Funnel allowed, it says so in plain words with Tailscale's page. "Start with Windows". "Waiting to be let in": each app that asks, the newest last, with its mark, the site the yes goes to by itself, the whole address below it, and what Aven knows of it (Claude's own; Gemini's to be compared; in red, a known name that goes elsewhere); "Show its code" shows six figures for two minutes. Below, the site whose request was last turned away, if any. "Let online apps fetch pictures from web addresses" (off at first; off, an app sends a picture itself, and never names a file of the laptop). "An app that cannot register itself": a name, then an ID and a secret, the secret shown once. Under "Apps that have come" an online app has the site it was let in for, "Only read" and "Disconnect".

**While online**, closing the window keeps Aven running with its sign by the clock: "Open Aven", "Go offline", "Quit". Aven goes online again at each start until "Go offline", and says so then, with "Go offline" beside it. Removing Aven closes the address and takes "Start with Windows" away.

## Print or save as PDF

`Ctrl+P` (the open note, else the notebook shown), a note's ⋯, or a notebook's menu. On the left the pages as they will be, on the right the choices, remembered on this computer:

- **Letters** 10 to 14 pt (11 at first).
- **Hidden answers**: Shown, Hidden, or At the end (each question numbered "Answer 1", the answers on new pages after the last note). Tables of one cell that look like answers are printed as tables, and the dialog says how many and how to turn them.
- **Pen marks** on or off, as "Hide pen marks"; **Ink** colours or black.
- **List of notes in front**, for several notes. Each note starts a new page.
- **Save as PDF** asks where; a file that is there is never written over (" (2)"), and nothing is written into the Drive copy, the old Aven's folders or Aven's own. **Print** opens the system's printer dialog.

A recording and a file are named, a picture on the web that was not got is named and not fetched; comments stand after their note. While it works: how many notes are on the pages, then "Making the pages…", and "Stop".

## Files in

Settings, Import and export ("Bring in files", "Bring in a folder"), or files dropped onto the list. Markdown, text, web pages, exported notes (.enex), pictures, PDF and sound. Nothing is written yet: a box says "38 notes, 112 pictures, into Polity." with the notebook to change, the folders that become notebooks, what was brought in before (a switch brings it again) and what is worth a look. "Bring in"; a bar with "Stop", and it goes on when the box is closed; then what came, with "Open the first".

- A Markdown file's facts at the top ("title", "tags", "created"…) are its title, tags and days; the head Aven's export writes is read back as such. Pictures and files beside it come with it; "[[Title]]" and links to other files of the same run lead to those notes. A link to a heading ("Rivers.md#delta", or "#delta" in the same file) leads to that heading, so a contents list comes back as links to its headings, and a video that Aven exported plays in its note again.
- Text is UTF-8, UTF-16 with its mark, else Windows-1252; lines a PDF broke are mended. A web page is cleaned as a paste is; its scripts and hidden parts do not come.
- A picture still on the web stays a chip with "Get it", as after a paste. Nothing is fetched.
- Pictures, PDFs and sound that no note names become notes with the file in them.
- A damaged file brings in what can be read; the box names each thing that cannot, and why. The box scrolls.
- Nothing is left out without a word: a title over 300 signs stands whole at the head of its note; a part of an exported note that Aven does not know stands as words at its end; what is beyond 20,000 files, or lies in more than 12 folders one in the other, is named.

**From Windows:** after installing, Aven stands in "Open with" for these kinds, and takes files dropped onto its icon; it never becomes the program that opens any kind by itself. Such files are looked at as above; several add up.

## Bring in a web page

Insert, the search box ("web"), or Settings, Import and export. An address and "Show": the page is fetched and shown as it would be kept, without its menus, scripts and hidden parts. Nothing is written before "Keep"; then its pictures are fetched and it becomes a note of kind clip, with the address, in the notebook chosen. A picture that does not come is named in words. Fetching says why when it cannot: no web address, this computer or its own network, not there, refused, over 20 s, over 10 MB, no web page, or nothing without scripts (then: choose the words in the browser and paste them).

## Export

From a note's ⋯ or a notebook's menu ("Export as Markdown"), or Settings, Import and export. A folder is chosen in the system's dialog. Nothing is ever written over or into a folder that was there: each export makes a new file or folder, " (2)" if the name is taken. The Drive copy, the old Aven's folders and Aven's own are refused, in words.

- **One note**: "Title.md", and "Title files" beside it with its pictures, recordings, files and drawings (only if it has some).
- **A notebook**: a folder of its name, one file a note, with "files" inside. While it is written its name says "(not finished)", also when it was stopped.
- **All notes as Markdown**: "Notes from Aven <day>", a folder for each notebook. Notes in the trash are left out. "(not finished)" as above.
- **Everything**: "Everything from Aven <day>", laid out as the Drive copy, with the trash, older texts and old records. "Bring back" takes it (Settings, Drive copy, "Bring back", then "Another folder" if Drive is used). While it is written its name says "(not finished)".

A note or notebook export shows how far it has got in a small box with "Stop"; from Settings, in a row there. What was written before a stop stays. At the end a toast says where it went and how many pictures or files were missing in the library.

## Trash, History, safety copies

- **Trash** (Settings, Library and trash, "Open trash"). A list like any other, with no new note. A note in it is only read: a bar with Restore stands where the tools were. Restore also by the right button, or the menu key, on a row. What was put there last stands on top, with the time it was put there. "Move to trash" shows a toast with Undo for 6 seconds.
- **History** (⋯ of a note). Older texts by day on the left, with why for special ones; the chosen one on the right with its number of words; "Bring this text back" brings text and title.
- **Bring in your old notes** (at the first start if the old library is there, later from Settings, Import and export). What was found, two switches, "Bring them in"; a bar with Stop, and it goes on when the dialog is closed; then the report: every word checked or not, what came, "Worth a look" with Open for each note, "Copy report" (numbers only). After the notes the same bar goes through their old pen marks, and the report has a line for them. A mark whose words are not certain is shown on a picture at the end of its note, and the note stands under "Worth a look". Marks that wait since an earlier version are placed at the start without a dialog; a toast says so.
- **Safety copies** (Settings, "See copies"). Day, number of notes and size; "Copy now", "Open folder", and "Look inside": search its notes, read one, "Bring this note back".

- **Drive copy** (Settings). Switched on, it says where Google Drive is and asks: make the folder there, another place, not now; without Google Drive the system's dialog comes at once. A folder that cannot be used is named in words, with the one above it offered. Of another library: "Bring it in" or another place. Written last by another computer: go on only if Aven is not used there any more. Then how it stands ("Everything is copied. 412 notes, 96 pictures, last at 14:05."), Open folder, Change, "Write everything again", and once what someone else had changed there. More than a day behind: a quiet line at the foot of the sidebar, which leads here.
- **Bring back** (at the first start of a new, empty Aven: "Do you have a copy in Drive?"; later from Settings, Drive copy). What is in the copy and who wrote it when, a switch for the older texts where the library is new, "Bring back"; a bar with Stop, and it goes on when the dialog is closed; then the report: every word checked or not, what came, what could not be read now with "Bring back again", "Worth a look" with Open for each note, "Copy report" (numbers only).

## When something is wrong

- A bar over the window says why words cannot be saved and what to do, and goes when a save works. Other trouble stands in it until closed.
- Closing with unsaved words asks: "Keep Aven open" or "Close anyway". The words are kept aside and come back as a note marked (rescued).
- A library that cannot be opened shows a page instead of Aven: for a damaged one, the newest safety copy that is whole, "Another copy", "Open folder", and afterwards what came of it in numbers.

## Search (`Ctrl+K`)

One field. Empty: opened last, the last eight searches ("Forget these" forgets them), and actions. Typed: notes, notebooks, actions, and a last row "Show all 34 in the list" (`Ctrl+Enter`) beside "Save this search". Arrows choose, Enter opens. A note shows the words round the found one with the word marked; a small sign says when it was found in a picture or a tag. A Hindi word is the same with the joiners some keyboards put into it and without. In the note that opens, the words and phrases typed are lit and the first is scrolled to, until something is written or Escape is pressed. Below: the special words; a press puts one into the field. While `#`, `tag:`, `in:` or `has:` is typed, what fits is offered first. A special word the search does not know is named in a line: it is looked for as written, and left out if nothing would be found with it.

## Home

Greeting and date, and Customize at the right. Then its parts, in the order chosen: Recent notes (the six opened last; where fewer were opened, those changed last follow), Pinned notes (hidden at first), My tasks (late, today and the next three days, a field to add, All tasks), Quick note (goes to the Inbox), Scratch pad (+ adds one, ⋯ renames it or removes it when it is empty; with more than one, tabs over the words). A right press on a note card gives the menu of the list.

Customize Home: a switch for each part, a grip to drag, up and down for the keyboard, "As it was at first". Home follows at once. With all parts hidden, Home says how to bring them back.

## Tasks

A field to add a task, with the day typed at its end shown beside it (× keeps the words as typed; "3/4" without a year is a day only after "on" or "by", else it is chapters) and a calendar (today, tomorrow, next Monday, a chosen day, no day). Then, each with its number and only when it has something: Late, Today, Coming (by day), No day, In your notes (the open to-dos, by note; the name is the link; it reads the 200 notes changed last and says how many more have some), Done (last 30 days, folded).

A task: tick, words (press to type over; Enter keeps, Escape does not), day, ⋯ (Edit, Day, Open its note, Delete with Undo). A drag orders the tasks without a day; onto Today or Coming it sets the day. A ticked one stays where it is, struck through, until the page is opened again. Ctrl+Z takes back the last change. The sidebar shows beside "Tasks" how many are late or due today.

In a note, with words chosen: ⋯ in the bar over them, Make a task.

## Settings

| Group | What is in it | Phase |
| --- | --- | --- |
| Appearance | theme, app text size | starter |
| Writing | usual size (17 at first), letter spacing, room between blocks ("More" at first), width, paper, font of new notes; smart lines (also on the pen's bar); tidy text pasted from a PDF; read the words in pictures, with how many are read and how many wait | 5, 6, 9 |
| Library and trash | trash, safety copies, where the library is | 1 |
| Drive copy | on or off, folder, how it stands, write everything again, bring back, what is not copied | 10 |
| AI helper | on or off, key, model, language, try it, what Google may do with what is sent | 11 |
| AI apps | the two doors, each off at first; online: the address, waiting apps and their codes; the apps that have come; what AI apps did | 13b |
| Import and export | in: files, a folder, a web page. Out: everything, all notes as Markdown or PDF. The old Aven: from this computer, or without it from its Drive copy or export file; last report; place old pen marks again | 2, 3, 13 |
| Shortcuts | every key, made from the lists | starter |
| About | version, where the library is, facts for help, licences | 14 |

## About

In Settings. The version; where the library is, with "Open folder"; "Copy facts for help", which puts the facts on the clipboard and shows them: versions, the screen, sizes, counts and the kind and time of the last troubles, and no title, word, name, address or key; and the licences of all that goes into the installer, each opened by a press.

## Dialogs drawn already (`npm run mockups`)

`?group=…` draws one group of Settings.
