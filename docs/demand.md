# What the owner wants

Taken from what the owner wrote about the old Aven between September and December 2026, and from 21 of their 74 notes (most of the others are empty or one line long). Their words are kept as written. **Asked** means they said it. **Seen** means it was found in those notes or in the old app: what follows from it is a guess, so let them correct it.

"Starter" means it works in this project today. A number is the phase that finishes it.

## The person

Studies for the UPSC examination, on one Windows laptop as far as is known. The notes read are in English and were made from PDFs, question sets, pictures of slides, a newspaper page and, it seems, AI answers. Keeps the notes in Google Drive too. Not a programmer: speaks of what they see, not of code.

## Data

| | Asked | What Aven does | Where |
| --- | --- | --- | --- |
| A1 | "any previous data will not be changed" | The old app and its folder are only read, from a copy. Every old record is kept as it was, beside the new note | 2, 3 |
| A2 | "Drive criteria will also be updated to match the new updated app"; "they are in seperate file in my drive that library" | A new Drive folder, one readable file per note, by notebook, with the pictures; and a way back from it | 10 |
| A3 | (seen) the old "Pull from Drive" could overwrite notes, and underline and alignment were lost on saving | Saved within half a second, history of every note, a checked copy every day, a second copy instead of overwriting | Starter, 1 |
| A4 | "access of trash in the setting" | Settings, Library and trash. Nothing is ever destroyed by itself | 1 |

## Look

| | Asked | What Aven does | Where |
| --- | --- | --- | --- |
| B1 | pages that "behave" like the app they showed, but "we have not to copy … such that any legal issue arrive … make our app more better in use ad user friendly" | The same ease, with Aven's own mark, colours, icons, words and proportions | `design.md` |
| B2 | "nedd not of glassey lokk … make it simple but elegant" | Flat, quiet surfaces; no glass, blur or gradients | Starter |
| B3 | "transfer the symbol of Aven upward so that space can be increased" | The mark is in the title bar | Starter |
| B4 | "three can be best but want white light … as one" | White (at first), Paper, Dark | Starter |
| B5 | "move the theme of background into the setiing" | Settings, Appearance | Starter |
| B6 | "how clear cut and very modern icons are given and there jobs not toomuch hustle, also seen when it is in full screen" | One toolbar row, one icon family, each with a tip; full screen for the note | Starter |
| B7 | "go through every icon one by one … is it working perfectly or not, and fix it" | Buttons are made from one list, and a test presses every one of them | Starter, every phase |

## Places

| | Asked | What Aven does | Where |
| --- | --- | --- | --- |
| C1 | "make the home screen much better"; "the main screen is left for note making not for other stuff" | Recent notes, tasks, a quick note, scratch pads; each can be hidden or moved | Starter, 8 |
| C2 | "option of spaces" | Spaces group notebooks | Starter, 4 |
| C3 | "organize the setting by more grouping and clicking groups show by side inwards settings options" | Groups on the left, the chosen group beside them | Starter, every phase |
| C4 | hide and drag sections, notebooks, home items | Hide, fold and drag | 4, 8 |
| C5 | (a guess: one title stands three times, twice in the trash) a note was copied to get it into another notebook | The notebook's name stands over the note; a press moves the note. Drag onto a notebook | Starter, 4 |
| C6 | (seen) 50 of 74 notes have no title, and about 30 of these are empty | The first line is the name; an empty note is never kept | Starter, 1 |

## Writing

| | Asked | What Aven does | Where |
| --- | --- | --- | --- |
| D1 | "option to increase or decrease the letters size"; "It is just zooming in on the page. There is no option to increase the size of the text letter" | Real letter size, for the note and for chosen words; the lines still fit the page | Starter |
| D2 | "Its page is zooming out and zooming in. We have to fix it completely." | The page cannot zoom: no key, wheel or pinch does it | Starter |
| D3 | "Even when the full width is on, it is not moving to the left side of the screen" | Wide uses the whole width; full screen hides the sidebar and the list | Starter |
| D4 | "There is no toggle option given." (headings that fold) | Every heading folds | Starter |
| D5 | "Option of superscript and subscript is not provided", "make it a visible button" | Buttons in the bar over chosen words and in the toolbar | Starter |
| D6 | tables: "add box every possible way row and lines, which only will fit one the page and texts should adopt the tables frame" | A + between any two rows or columns; drag a line. The page never gets wider: a table fits it, or, made wider, scrolls sideways in its own frame (F6) | Starter, 15 |
| D7 | "see how clear options are given when texts are selected" | A small bar over chosen words | Starter |
| D8 | "when i click Bold and start writing the Bold should be highlighted" | Buttons light up for what is on at the caret | Starter |
| D9 | "highlights and drawn lines must look the same in and out of focus mode"; "first fix the Inkite problem" | A pen line under words becomes a real underline; other marks hang on their word. Nothing is placed by numbers on the page, so nothing can drift | Starter, 3, 7 |
| D10 | no new box on the page at a right click | There are no floating boxes; old ones come in as a side note | 2 |
| D11 | (seen) terms in yellow, often bold, then a colon and the meaning: `==**Term**==: explanation` | Key term: bold and highlight in one press | Starter |
| D12 | (seen) text from PDFs, with broken lines and lone `●` signs | Tidy up | 6 (written and tested in `src/shared/text/tidy.ts`, not connected yet) |
| D13 | (seen) long question sets with one-cell answer tables, one of them with 165 pen strokes: used like paper | Hidden answers, hide all, hide the ticks to try again | Starter, 5, 7 |
| D14 | (seen) pictures of slides in some notes; one page pasted from a newspaper, with 35 pictures from the web | Paste, size, look at in full, draw on, search the words in them. Pictures from the web come only at a press | Starter, 6, 9 |
| D15 | (a guess) a note open beside a PDF or a video | Works well in half a laptop screen | Starter |
| D16 | (a guess) UPSC material is in English and Hindi, though no Hindi was in the notes read | Both are equal: letters, search, input method | Starter |

## Beyond

| | Asked | What Aven does | Where |
| --- | --- | --- | --- |
| E1 | "lets go further make aven more powerful" | Search with filters, saved searches, words in pictures | 9 |
| E2 | (seen) a study guide the old helper made, it seems from pictures in another note | Ask, explain, translate, make questions; always shown first, never put in by itself | 11 |
| E3 | "build the .exe app file" | An installer, tried on a real Windows machine | 0, 14 |
| E4 | voice recordings exist in the old app | Record in a note | 12 |
| E5 | "we will plan with high model but will implement with lower model to save token" | These phases | all |
| E6 | "Any AI app like Gemini and Claude, in particular, both, and it can change or delete one notes. It should have full function." "which notes? All of them." "any can make notes, can highlight, can add images, can also comment, can also bold, italic, underline. Once an AI app can control the app inside." | AI apps find, read, make, change, format, comment, add pictures, move, tag and delete notes, once switched on. Each change goes into History first and can be undone | 13b |
| E7 | "Currently not for browser. If browser do not need any extra effort, we can include browser also." "We will build online too, so that Gemini could access also." | An online door through the owner's own address: the Gemini app and Claude on the web and the phone, while the laptop is on. Only someone at the laptop can let an app in | 13b |

## Asked on 1 January 2027

| | Asked | What Aven does | Where |
| --- | --- | --- | --- |
| F1 | "Table of Contents: background colour and text colour can be picked; sections as numbers, bullets, or toggles." | A contents list of the note's headings, always up to date: numbers, bullets or folds, a ground and letters in the note's colours | 15 |
| F2 | "Long notes: larger default text and more room between blocks." | New notes start at 17 px with more room between blocks; both are settings of the note, and old notes keep their look | 15 |
| F3 | "Inline video: videos attached to notes play in place, speed up to 2×, on desktop drag either edge to resize." | A video file plays in its note, up to 2×; either edge makes it narrower or wider. A video on the web stays a link | 15 |
| F4 | "The link attached to a heading is not showing as a link when the mouse hovers over it (no hover indication / not behaving like a clickable link)." | A web link shows the hand and where it goes, and a press opens it in the browser, in a heading as anywhere | 15 |
| F5 | "Heading anchor links: every Large/Medium/Small Heading has its own link; paste it in any note's text; clicking smoothly opens the target note and places that heading at the top of the screen, even in the middle or bottom of the note." | "Copy link to this heading"; pasted, a chip; a press opens the note with that heading at the top | 15 |
| F6 | "Scrollable tables: the page stays as it is, the table independently scrollable, content as large as wanted without disturbing the page layout." | A table may be wider than the page and scrolls sideways in its own frame; "Fit to the page" brings it back | 15 |
| F7 | "Letter spacing control." | Letter spacing, a setting of the note and of new notes; Hindi stays joined | 15 |
| F8 | "Per-cell table fill: fill colour into a single cell, not just a whole row or column." | "Cell colour" for the cell at the caret or the chosen cells | 15 |
| F9 | "Preserve formatting on paste: copying any notes from any notebook, bold and highlight come through exactly in the destination." | Every look comes through between notes exactly; bold and highlights come in from other apps and the old Aven, and go out to them | 15 |
