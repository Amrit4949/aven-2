# Phase 07: the drawing box, and the pen

**Goal.** Maps, diagrams and handwriting have a place of their own in the note, and a real pen feels right.

**Read.** `src/editor/pen/` (all), `src/shared/ink/` (all), `docs/traps.md`, `src/app/note/PenBar.tsx`.

**The owner gets.** Draw on an empty place and a drawing box appears there. A practice set can be used again with the marks hidden.

## Steps

1. **Block `drawing`** `{ bid, height, paper: 'blank' | 'ruled' | 'grid', ink: Stroke[] }`, `height` and points in thousandths of its width, so it fits any page and never moves. An atom; can be chosen, dragged, cut, copied. Add it to `WITH_ID`, `readFacts` (`drawing`), `docs/note-format.md`.
   Its view (`drawingView.ts`) draws one SVG. A new stroke adds one path; it does not draw the others again. Colours are names, as everywhere.

2. **How it comes.** Insert, Drawing. Or with the pen: a stroke that starts more than 3 em from any word, or in an empty note, makes a box below the block above it (`onBlank` in `penLayer.ts`; today such a stroke would go to the nearest word). While the pen is on, strokes that start in a box stay in it. It grows by itself when one draws near its lower edge; its lower edge can be dragged, not above the lowest stroke. Its menu: paper, clear, copy as picture, save as picture, delete.

3. **The pen itself.** In `penLayer.ts`:
   - Pressure works already. The other end of the pen (`buttons & 32`) rubs out while it is turned.
   - Once a pen was seen, touches never draw: they scroll the page. The layer has `touch-action: none`, so scroll by hand from the moves of the finger. The palm: a touch while the pen is near, or within 500 ms after, does nothing.
   - Shift held: a straight line; near level or upright it snaps.
   - A press without moving makes a dot.
   - At 2,000 strokes in one box, say so and offer a new one.

4. **Using a set again.** In the pen's bar and in Note options: "Hide pen marks" (ticks, rings, coloured underlines, drawings on pictures; a class on the note, kept for this visit, the note is not changed). And "Clear pen marks": takes them all off the words as one undo step, highlights stay.

5. **Old drawings.** A picture whose file has `data.strokes` (from phase 02) gets "Edit drawing" in its menu: it becomes a box with those strokes; one undo makes it a picture again.

6. **Picking up a drawing**: with the pen off, a press chooses the box; two presses switch the pen on in it.

## Tests

`test/app/pen.mjs` with real pointer events of all three kinds (`mouse`, `pen`, `touch`): underline, tick, ring, on a picture, on an empty place, erasing with either end, palm, Shift, 2,000 strokes, undo after each, folding and deleting the block above, another text size and width: the drawing keeps its look.

## On the owner's computer

If there is a pen or a touch screen: five minutes of writing by hand. Does the line follow without a gap? Does the hand on the screen leave marks? Does the finger scroll?

## Done when

- [ ] Nothing drawn ever moves against what it was drawn on: at 480 to 1600 px, sizes 12 to 28, all three fonts.
- [ ] With 500 strokes in a box a new one follows the pen without delay (under 16 ms for each move).
- [ ] Undo takes back exactly one stroke, also after the box grew.

**If it does not work.** Two honest tries, then the stronger model. The heart is `penLayer.ts`; do not begin it anew.

**Not now.** Shapes that become perfect, reading handwriting as words, layers.
