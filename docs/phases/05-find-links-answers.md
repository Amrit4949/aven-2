# Phase 05: find, links, comments, hidden answers

**Goal.** Find anything inside a long note, join notes with each other, remark on words, and use notes to test oneself.

**Read.** `docs/note-format.md`, `docs/traps.md` (TipTap), `src/editor/commands/registry.ts`, `src/editor/plugins/folding.ts`, `src/editor/commands/wrap.ts`, `src/app/note/NoteView.tsx`.

**The owner gets.** Ctrl+F. `[[` to link a note, and "Linked from" under each. Comments. All answers hidden or shown with one press. A list of the headings, and the number of words.

*Two sessions: steps 1 to 4, then 5 to 10.*

## Steps

1. **Find**, `src/editor/plugins/find.ts` and `src/app/note/FindBar.tsx`. Ctrl+F opens the bar at the top right of the page, over it, moving nothing. Words chosen in the note are taken over.
   - State in the plugin: `{ words, exact, hits: [from, to][], at }`. Hits are `Decoration.inline`, the current one stronger; they are never written into the note.
   - Look in the joined text of each text block, so a hit may run over bold and plain; a picture or a link counts as one sign. Compare after `normalize('NFC')`, without regard to capitals unless "Aa" is on, and keep the map from letters to places. At most 5,000 hits.
   - Enter and Shift+Enter go on and back, with "3 of 12"; `reveal()` opens a fold, and a hidden answer opens for this visit. Escape closes and leaves the caret at the hit.
   - Ctrl+H adds "Replace with": this one, or all. One undo step for all; the new words take the marks of the first replaced letter.

2. **Lit after a search.** `openNote(id, { find })`: words and phrases of the query are lit in the opened note and the first is scrolled to. They go out at the first change or with Escape. No bar.

3. **Links.** Package `@tiptap/suggestion`, the version of the other TipTap parts. `[[` opens a list: eight notes by what is typed, then "New note "…"". Enter puts in a `noteLink`; typing a full title and `]]` does too. A press opens the note, and scrolls to the heading of `anchor`. The link shows the note's name of today (one call `titles(ids)` when a note opens; the document stays as it is); a target in the trash is grey and says so.
   *Copy a link* in Note options: puts the title as text and the chip as HTML, so pasted into a note it is a link.

4. **Linked from.** Under the note, outside the editor, folded with its number: the notes that point here (`linksTo(id)`), each with the line around the link. Nothing at all when there are none.

5. **Comments.** Command `comment`, Ctrl+Shift+M, only with words chosen. A small box beside the words: the text, Save. The words get a dotted line; a press shows the comment with Edit, Done. "Comments" in Note options lists all of the note, also done ones, and those whose words are gone with their old words. Library: `comments(noteId)`, `saveComment`, `commentDone(id, done)`. Copying a note copies them (phase 04).

6. **Hidden answers that do not change the note.** Today opening one is a change of the document. Replace TipTap's view with our own (`src/editor/plugins/hiddenAnswer.ts`): node names stay `details`, `detailsSummary`, `detailsContent`; `persist` false; which are open is kept in the plugin's state by `bid`, for this visit; a new one is open. All are closed when a note opens. `ignoreMutation` for the button, or the view is made new at each press.
   - Command `answers`, Ctrl+Shift+A, "Show or hide all answers": in the toolbar beside Hidden answer, lit while they are shown.
   - "Turn answer tables into hidden answers (12)" in Note options, only when there are tables of one cell that begin with Answer, Ans, Explanation or उत्तर: the line before becomes the visible line if it ends with a question mark or is an option line, else "Answer". One undo step.

7. **Quiet changes.** *Built otherwise, on the owner's word: folds are kept beside the note, and no quiet save exists (`docs/decisions.md`, 16).* Folding is kept in the note, but is not writing. `toggleFold` and `foldAll` set the meta `quiet` and `addToHistory: false`. If all that is unsaved is quiet, `saveNote(id, { doc, quiet: true }, rev)` changes neither `updatedAt` nor the versions. In `test/app/keys.mjs`, "Fold this part" is taken back by pressing it again, not by undo.

8. **Outline and words.** "Outline" in Note options: the headings as a list, a press goes there and opens its folds. In the foot: "1,240 words"; with words chosen "132 of 1,240 words". Counted 300 ms after the last key, not at each.

9. **Date.** Insert, Date: today as text, "22 December 2026".

10. **Settings, Writing**: usual text size, width, paper and font for new notes (setting `writing`, given to `createNote` as `page`), smart lines (moves here from the pen's bar as well).

## Tests

Quick: the map of places with Hindi, with a hit over two marks, with a picture in the middle; replace all. App: all of "The owner gets"; opening and closing every hidden answer and folding every heading leaves `updatedAt` as it was; each new key is in `keys.mjs`.

## Done when

- [ ] In a note of 59 KB a typed letter in the find bar answers within 50 ms.
- [ ] Reading a note with answers and folds never makes it "just changed".
- [ ] Renaming a note breaks no link.
- [ ] Escape: menu first, then find bar, then the lit words, never the note.

**Not now.** A map of all links, mentions of notes that are not linked, answers to comments by others.
