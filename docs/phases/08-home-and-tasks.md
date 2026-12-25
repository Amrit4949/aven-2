# Phase 08: Home and tasks

**Goal.** Home shows what the owner wants to see there, and nothing else. All that is to be done, written as a task or as a to-do in a note, stands in one place.

**Read.** `src/app/home/Home.tsx`, `src/main/library/places.ts` (tasks), `src/shared/doc/read.ts` (`todos`), `docs/screens.md` (Home, Tasks), the drag and undo of phase 04.

**The owner gets.** Customize Home. Tasks by day: late, today, coming. To-dos of all notes with one press to the note.

## Steps

1. **Tasks can be changed.** In `Places`: `saveTask(id, { text?, dueOn?, position? })`, `removeTask(id)` (sets `deletedAt`), `restoreTask(id)`. An empty text is not saved. `dueOn` is a day of this computer's clock, `2026-12-31`; never make it from `toISOString()`, which is a day off in the evening.

2. **A day typed with the task.** `src/shared/text/dayIn.ts`: `dayIn(text, now): { text, dueOn } | null`. Only at the end of the text: `today`, `tomorrow`, `day after tomorrow`, a weekday (`mon` to `sunday`, the next one that comes, never today), `25 dec`, `25/12/2027`, `25.12.2027`, each also after "on" or "by"; `25/12` only after "on" or "by" (changed in the review: "GS 2/3" is no day). A day and month already past means next year. While typing, the found day shows as a chip beside the field with an ×; with × the words stay as typed. A calendar button gives today, tomorrow, next Monday, "Choose a day" (`<input type="date">`), and "No day".

3. **To-dos from notes.** `noteTodos(): { noteId, title, items: { place, text }[] }[]` in the library: notes with `has` ` open-todo ` that are not in the trash, read with `readFacts`; `place` is its number among all to-dos of the note, done ones counted too. Keep the result in memory by note and `rev`, so only changed notes are read again. At most 200 notes, the last changed first.
   Ticking one: `tickTodo(noteId, place, text)` goes to that to-do, looks if its words are still `text` (else looks for the same words elsewhere in the note, else answers false and the page reads again), sets `checked`, and saves like any change, with `rev`. **If that note is the open one, do it in the editor**, not in the library.

4. **Tasks page.** Groups with their number: Late, Today, Coming (by day), No day, In your notes (by note, its name is the link), Done (last 30 days, folded). A group with nothing in it is not shown. A task: tick, text (press to edit, Enter keeps, Escape does not), day (press for the calendar), ⋯ with Edit, Day, Open its note, Delete. Delete has Undo. Drag orders the tasks within "No day"; a drag onto Today or Coming sets the day.
   In a note: with words chosen, "Make a task" in the bar's ⋯; the task keeps `noteId`.
   A ticked task stays where it is, struck through, until the page is opened again: so a wrong press is easy to take back.

5. **The number that waits.** Beside "Tasks" in the sidebar: late plus today, only when there are any. No other reminder, no sound, no window that pops up.

6. **Customize Home.** A button at the right of the greeting opens a small dialog: Recent notes, Pinned notes (hidden at first), My tasks, Quick note, Scratch pad; each with a switch, a grip to drag, and ↑ ↓ for the keyboard. The setting is `home` `{ order, hidden }`; a name that is not known is ignored, a new one is added at the end. "As it was at first" puts it back. Home redraws at once behind the dialog.
   On Home, My tasks shows late, today and the next three days, then "All tasks".

7. **Recent notes**: the notes *opened* last, not only changed (the look of this computer keeps the last 30 ids with their time); a card's right press is the menu of the list.

## Tests

`test/days.test.ts`: every form of step 2, on 31 December, on a Sunday, on 29 February, a text that only looks like a day ("Read chapter 12", "Money bill 110"). `test/library.test.ts`: tasks changed, removed, brought back; to-dos in tables, in answers, two with the same words; a note changed meanwhile. App: tick a to-do of the open note and of another one; undo; customize and restart.

## Done when

- [ ] A to-do ticked on the Tasks page is ticked in the note, and the other way round, also when that note is open and being typed in.
- [ ] With 2,000 notes, 300 of them with to-dos, the page opens in under 200 ms, the second time under 50.
- [ ] Every widget can be hidden; with all hidden Home still says how to bring them back.
- [ ] Late is right at five minutes past midnight, without a restart.

**Not now.** Repeating tasks, reminders by Windows, times of day, a calendar.
