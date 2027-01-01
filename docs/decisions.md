# Decisions

Each was made with a reason, and each can be changed by the owner. A phase follows this list; if the owner decides otherwise, change the line here first.

## Settled

| # | Decision | Why |
| --- | --- | --- |
| 1 | A new app beside the old one: name "Aven 2", program folder `Programs\aven-library`, data folder `%APPDATA%\Aven 2` | The old app keeps working until the new one has earned its place. All three differ from the old app's (`Aven`), so neither can touch the other |
| 2 | Notes are kept in one SQLite file in the main process; pictures as files beside it | A save is whole or not at all, even if the power goes. Search is quick with thousands of notes |
| 3 | A note is one structured document (JSON), not Markdown | Underline, letter size, colours, hidden answers and pen marks can be kept. The old app lost them because Markdown has no place for them |
| 4 | Markdown is written for people: the Drive copy and export | A note can be read without Aven |
| 5 | Pen marks belong to words, or to a picture, or to a drawing box | Positions on a page drift as soon as a line wraps differently |
| 6 | The page never zooms. Letter size is a setting of the note; the whole app has a size too | Asked for (D1, D2) |
| 7 | White, Paper, Dark. White at first | Asked for (B4) |
| 8 | Widths: Standard and Wide. Paper: blank, ruled, grid. Letters: sans, serif, mono | The old app had six sizes and six fonts; three choices each cover them. An old wide page comes in as Wide |
| 9 | No floating boxes on the page | They got in the way (D10) |
| 10 | Trash gives back; it never empties itself, and there is no "delete for ever" at first | A note cannot be written a second time, and space is cheap |
| 11 | Look and pane sizes belong to the computer; everything else to the library | A laptop and a big screen need different sizes |
| 12 | Drive: Aven writes, Drive for Desktop uploads. Nothing there is ever deleted by Aven, only moved to its own `_aven/trash` | The old "Pull from Drive" could overwrite notes |
| 13 | The AI helper is Google's Gemini with the owner's own key, kept locked by Windows | They have a key and use it. In the old app the key lay open in a settings file |
| 14 | No sign-in to Aven, no server of ours, no counting of use. AI apps (17) sign in only to the owner's own laptop, and only when the owner lets them | It is a private notebook |
| 15 | Hindi and English are equals: bundled fonts, search, input method | UPSC material is in both, and the old app could read Hindi in pictures. None was seen in the notes read |
| 16 | Which headings are folded is kept beside the notes (the setting `folds`), never in a note | Folding is reading. In the note, each fold would write the whole note anew, give it a new `rev`, and could make a second copy of it or bring it into the Drive copy as changed. Beside it, the worst that can go wrong is a fold that is open again. It is not lost to the Drive copy or to "Everything" (phases 10, 13): both hold the settings, and every safety copy does. The PDF or Markdown of one note shows all its words, folded or not |
| 17 | AI apps may find, read, make, change and delete notes, all of them, once the owner switches it on: Claude's desktop app on this computer; online, through the owner's own address, the Gemini app and Claude on the web and the phone. Every change goes into History first and can be undone; nothing is deleted for good | Asked on 27 December 2026 (E6, E7): "It should have full function", "both Gemini and Claude chat app", "We will build online too, so that Gemini could access also". Off until switched on, because what an app reads goes to its company. Phase 13b |
| 18 | A table fits the page at first. Made wider, it scrolls sideways in its own frame; the page itself never scrolls sideways, and a table without the new mark is held to the page as before | Asked on 1 January 2027 (F6): tables of many columns were squeezed, and the page must stay as it is (D6) |
| 19 | A video file kept in a note plays in it; a video on the web stays a link that opens in the browser | Asked (F3). A file needs nothing from outside; a web player would need a foreign page inside the note |
| 20 | Letter spacing and the room between blocks are settings of the note, as letter size is (6). New notes get more room and 17 px; a note that lacks a setting keeps its old look | Asked (F2, F7). No old note may change: "ANY PREVIOUS DATA WILL NOT BE CHANGED" |

## Left out at first

Each can come back if it is missed; the data for it is kept.

| Left out | Why |
| --- | --- |
| Links map (the picture of notes joined by lines) | Each note shows what links to it instead (phase 5) |
| Supabase connection | No wish for it was found; it is one more way for notes to leave the computer. The MCP server, left out here at first, was asked for on 27 December 2026: see 17 |
| Slab, script and handwritten letters; page sizes A4, 1280, 1800, 2800 | See 8. Printing has real A4 |
| Live web pages inside a note (`html:live`) | Runs foreign code beside the notes |
| A video of the web that plays inside a note | Needs a foreign page inside the note. An old one comes in as a link, which opens in the browser. A video file plays in the note (19) |
| Ready-made notes (lecture, meeting, source, daily log) | No sign of their use in the notes seen. A note can be duplicated (phase 4) |
| Speech turned into words, spoken commands, "Scan a page" with the camera | The sound is kept (phase 12); a photo goes in by paste or drag (phase 6) and its words can be searched (phase 9) |
| Home widgets for activity, links, tags, "verify", captured | The new Home is for writing and for what is due |
| Tabs like a browser | Back and forward, pinned notes and search do the work |

## For the owner to decide

| # | Question | Until then |
| --- | --- | --- |
| Q1 | Where does this project live? | Answered on 22 December 2026: in a private repository on GitHub |
| Q2 | Is Aven used on one computer or on several? | One. With several, a phase for joining both sides follows phase 10 |
| Q3 | Is there a pen or a touch screen? | Mouse, pen and touch all work; phase 7 is tried with what there is |
| Q4 | Is anything on the "left out" list missed? | The MCP server, answered on 27 December 2026 (17); a video file playing in its note, on 1 January 2027 (19). The rest stays left out |
