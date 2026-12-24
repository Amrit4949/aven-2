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

Search (opens the box, `Ctrl+K`), New note. Home, Notes, Tasks. Pinned. Notebooks by space, with a count each; the Inbox is first. Tags, one inside the other. *Clips, only when there are any (4). Saved searches (9).* Settings at the foot.

- A press opens the place. The name of a section folds it. The + makes a notebook. *Right press or the ⋯ that shows on hover: rename, move to a space, delete; drag to order, drag notes onto a notebook (4).*

## List

Name of the place, number of notes, sort, new note here. A row: notebook (when the place mixes several) and time, name in bold, two lines of words, a small picture. Pinned notes first. *Filter field, several at once with Ctrl or Shift, a bar for them, right press menu, drag the edge to resize (4).*

## Note

| Part | From left to right |
| --- | --- |
| Top | list on or off, full screen, notebook (press to move the note), name, pinned, ⋯ |
| Tools | Insert, undo, redo, kind of text, letter size, B I U S, highlight and its colours, key term, x² x₂, bullets, numbers, to-do, link, hidden answer, quote, code; what does not fit is in More; Draw stands at the end |
| Page | title, then the note |
| Foot | tags, add tag, whether it is saved |

- **⋯ Actions**: pin, fold all, open all, history, move to trash; *find (5), comments (5), what links here (5), duplicate (4), copy a link (5), export and print (13)*. **Appearance**: text size, width, paper, font, of this note.
- **Over chosen words**: B I U S, highlight, key term, size, x² x₂, link; *comment (5), make a task (8), ask the helper (11)*.
- **Insert**: table, hidden answer, callout, to-do, code block, divider, link; *picture and file (6), drawing (7), recording (12), date (5)*.
- **Table**: a + between any two rows or columns; the grips open a menu: insert, move, colour, fit to words, same widths, header, merge, delete. Drag a line to change widths. It never gets wider than the page.
- **Picture**: drag its corner; *press twice to see it large, menu with sizes, caption, copy, save, words in it (6, 9)*.
- **Draw**: pen, highlighter, eraser, colours, three thicknesses, smart lines, undo, redo, Done. A line under words becomes an underline; through them, strikes them; the highlighter marks; a loop becomes a ring. Anything else stays as drawn, on the nearest word or on the picture under it.
- **Heading**: the little arrow left of it folds its part.

## Trash, History, safety copies

- **Trash** (Settings, Library and trash, "Open trash"). A list like any other, with no new note. A note in it is only read: a bar with Restore stands where the tools were. Restore also by the right button, or the menu key, on a row. "Move to trash" shows a toast with Undo for 6 seconds.
- **History** (⋯ of a note). Older texts by day on the left, with why for special ones; the chosen one on the right with its number of words; "Bring this text back" brings text and title.
- **Bring in your old notes** (at the first start if the old library is there, later from Settings, Import and export). What was found, two switches, "Bring them in"; a bar with Stop, and it goes on when the dialog is closed; then the report: every word checked or not, what came, "Worth a look" with Open for each note, "Copy report" (numbers only). After the notes the same bar goes through their old pen marks, and the report has a line for them. A mark whose words are not certain is shown on a picture at the end of its note, and the note stands under "Worth a look". Marks that wait since an earlier version are placed at the start without a dialog; a toast says so.
- **Safety copies** (Settings, "See copies"). Day, number of notes and size; "Copy now", "Open folder", and "Look inside": search its notes, read one, "Bring this note back".

## When something is wrong

- A bar over the window says why words cannot be saved and what to do, and goes when a save works. Other trouble stands in it until closed.
- Closing with unsaved words asks: "Keep Aven open" or "Close anyway". The words are kept aside and come back as a note marked (rescued).
- A library that cannot be opened shows a page instead of Aven: for a damaged one, the newest safety copy that is whole, "Another copy", "Open folder", and afterwards what came of it in numbers.

## Search (`Ctrl+K`)

One field. Empty: opened last, and actions. Typed: notes, notebooks, actions. Arrows choose, Enter opens. Below: the special words one can type. *Found words shown lit, saved and recent searches (9).*

## Home

Greeting and date. Recent notes (six cards), My tasks with a field to add, Quick note (goes to the Inbox), Scratch pad: + adds one, ⋯ renames it or removes it when it is empty; with more than one, tabs over the words. *Customize: order and hide (8).*

## Tasks

*Grouped: late, today, coming, no date, done; to-dos from notes with a link to the note; due dates; edit and delete with undo (8).*

## Settings

| Group | What is in it | Phase |
| --- | --- | --- |
| Appearance | theme, app text size | starter |
| Writing | usual size, width, paper, font; smart lines; tidy after paste (6); words in pictures (9) | 5 |
| Library and trash | trash, safety copies, where the library is | 1 |
| Drive copy | on or off, folder, state, bring back | 10 |
| AI helper | key, model, language | 11 |
| Import and export | the old Aven: from this computer, or without it from its Drive copy or export file; last report; place old pen marks again. *Files in, everything out (13)* | 2, 3, 13 |
| Shortcuts | every key, made from the lists | starter |
| About | version, licences | 14 |

## Dialogs drawn already (`npm run mockups`)

`?group=drive | writing`. The numbers in them are made up.
