# Phase 04: notebooks, spaces, tags and lists

**Goal.** Everything can be renamed, moved, ordered and hidden where it stands, and one can work with many notes at once.

**Read.** `docs/screens.md` (Sidebar, List), `src/app/shell/Sidebar.tsx`, `src/app/list/NoteList.tsx`, `src/main/library/places.ts`, `src/app/ui/controls.tsx`, `src/app/ui/layers.tsx`.

**The owner gets.** Drag a note onto a notebook. Right press on anything. Choose ten notes and move them. Undo for each of these.

## Steps

1. **What the library must be able to do.** In `Places` (or a new class `Order` in the chain):
   - `order(what: 'spaces' | 'notebooks' | 'tags', ids: string[])` writes `position` 1, 2, 3.
   - `removeNotebook(id)` answers the ids of the notes that went to the Inbox; `bringNotebookBack(id, noteIds)`.
   - `removeSpace(id)`: its notebooks stay, without a space; answers their ids; `bringSpaceBack(id, notebookIds)`.
   - `renameTag(from, to)`: also every tag inside it; if `to` is there already the two become one. `removeTagEverywhere(path)` answers the ids of the notes that had it. Both make `find` new for those notes.
   - `duplicate(noteId)`: same words, tags, look and pictures, a title with "(copy)", its comments with new ids (also in the marks), new `bid`s.
   - `Where.spaceId`: all notes of a space.

2. **A menu that filters.** `Menu` shows a field for `search` but does nothing with it. Make it filter its rows by the typed words, arrows and Enter choose. From it `MovePicker`: notebooks by space, the last three used on top, and at the end "New notebook "…"" with what was typed. Use it in the note's top bar, the list and the bar for several.

3. **Right press, and ⋯ on hover**, one `placeMenu(place)` for the sidebar:
   - Notebook: New note here, Rename, Move to a space, Delete notebook ("Its 12 notes go to the Inbox"). The Inbox has only New note.
   - Space: New notebook here, Rename, Delete space. A press on its name shows all its notes.
   - Tag: Rename, Delete tag ("Taken off 8 notes").
   - Rename happens in the row: a field with the name chosen; Enter or leaving keeps it, Escape does not. A new notebook or space starts in this state.

4. **Drag**, `src/app/ui/drag.ts`, with the browser's own drag events and the types `aven/notes`, `aven/notebook`, `aven/section`:
   - notes onto a notebook: move; onto a tag: add the tag; onto the Trash: not possible there.
   - a notebook between two others (a 2 px blue line), or onto a space.
   - sections among each other.
   The row under the pointer is tinted when it can take what is dragged. Escape leaves everything as it was. Several chosen notes go together, with their number at the pointer. All of this also exists in menus, for the keyboard.

5. **Sections**: Pinned, Notebooks, Tags (and later ones) in the order and with the hidden ones of the setting `sections`; a menu on the title: Move up, Move down, Hide; at the foot of the sidebar's own menu: "Show: Pinned, Notebooks, Tags". Folded or open is part of `Look`.

6. **The list.**
   - *Long lists*: 200 rows, and 200 more when the end comes near. Rows get `content-visibility: auto` and `contain-intrinsic-size`. After a refresh the same number is loaded again and the place in the list stays.
   - *Filter*: an icon in the head opens a field; it knows the same special words as the search; Escape empties it, then closes it.
   - *Several*: Ctrl+press, Shift+press, Ctrl+A in the list. A bar takes the head's place: "3 chosen", Move, Tag, Pin, Trash, close. What is chosen is forgotten when the place changes.
   - *Right press*: Open, Pin, Move to, Add tag, Duplicate, Move to trash. In the trash: Restore.
   - *Keys*: ↑ ↓ go from note to note (a note opens 150 ms after the last press, so holding the key does not open each), Home, End, Enter goes into the note, Delete moves to the trash.
   - *Width*: drag the edge, 280 to 400; two presses set 320; `role="separator"` with ← →. Kept in `Look.listWidth`.

7. **Undo** for every one of these with the toast of phase 01: "3 notes moved to Ethics. Undo".

8. **Clips**: a row in the sidebar, only when there is a note of kind `clip`.

## Tests

`test/library.test.ts`: order; tag renames with sub-tags and into one that exists; removing and bringing back; duplicate shares pictures and not comments. `test/app/places.mjs`: rename, drag a note, drag a notebook, choose several with Shift, undo, 500 notes scrolled to the end, list keys, and with the keyboard only.

## Done when

- [ ] Each action works by mouse, by menu and by keyboard, and has Undo.
- [ ] With 2,000 notes: opening "Notes" under 150 ms, scrolling without a white gap.
- [ ] Moving a note while typing in it loses no letter and does not change its time.
- [ ] Very long names are cut with …, and shown whole in the tip.

**Not now.** Notebooks inside notebooks, colours or pictures for notebooks, a page of its own for a space.
