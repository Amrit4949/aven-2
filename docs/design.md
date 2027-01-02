# How Aven looks

Calm: a quiet place to study, not a machine to operate. The values are in `src/app/styles/tokens.css`; this page says how to use them.

## Rules

1. **Surfaces.** The window is `--ground`. What one works in is `--panel`. Things that float (menus, tips, the bar over chosen words, dialogs) are `--raised` with a shadow. Nothing else has a shadow. Nothing is see-through, blurred or shaded from one colour into another, but for one thing: at the edge of a table wider than the page, where more of it lies, a narrow shade (`--shade`, 16 px) says so. Without it a table cut at the edge of a column looks whole.
2. **Red is rare.** Only the mark, New note, and words that destroy (`--danger`). Blue (`--select`) means focus, chosen, on. Everything else is grey. A screen with more than one red thing on it is wrong.
3. **One family of icons.** `src/app/ui/icons.ts`: 24 grid, one line of 1.75, round ends, drawn by us, inside 3 to 21. Sizes 18 in bars and the sidebar, 16 in menus and lists, 14 beside small words.
4. **Show what is used every minute; keep the rest one press away.** A bar never wraps to two rows: what does not fit goes into More. What destroys stands last, in red, with a word, never as a lone icon.
5. **Say what a control changes.** This note, new notes, or the whole app: the label says which.

## Values

| | |
| --- | --- |
| Letters | Archivo, with Noto Sans Devanagari for Hindi. 12 small facts, 13 previews, 14 everything, 16 names of parts, 20 dialog titles, 24 page titles. Weights 400, 500, 600. No capitals-only labels |
| Corners | `--r-xs` 4 ticks and keys, `--r-sm` 6 buttons and rows, `--r-md` 8 cards and menus, `--r-lg` 12 panels and dialogs |
| Shadows | `--shadow-1` the chosen part of a switch, `--shadow-2` menus and tips, `--shadow-3` dialogs |
| Gaps | 4, 8, 12, 16, 20, 24, 32, 40, 48 |
| Heights | title bar 40, button and menu row 32, small button 28, list row about 88 |
| Widths | sidebar 248, list 320 (280 to 400), menu 248, Settings 880 by at most 680 with 220 for its groups |
| Time | `--fast` 120 ms, `--med` 180 ms; fades and short slides only; none at all when the person asks for less motion |

## Behaviour every part has

- Hover, pressed, focus (a 2 px blue ring), on, and greyed. `controls.tsx` has them; use those parts and do not make new ones for what they already do.
- A tip after a short wait: the name, and the key if it has one. Keys are written `Ctrl+K`, never with ⌘.
- Tab goes through every control in reading order. Lists and menus answer to the arrow keys. A dialog keeps the focus inside, and gives it back to the button that opened it.
- Words on their ground have a contrast of at least 4.5 to 1. `--text-3` is only for hints and greyed things.
- Works in White, Paper and Dark, at app sizes 90 to 150 %, and in windows from 480 × 400 up.
- An empty place says in one line what will be here and offers the one thing to do. No pictures, no jokes.

## Words

Plain, short, in sentence case, as one would say it: "Move to trash", "Not saved yet. Trying again". Say what happened and what to do, never a code. No exclamation marks. The things are called: note, notebook, space, tag, task, trash, hidden answer, key term, callout, safety copy, Drive copy. Dates "14 Dec", "Yesterday", "9:40 am"; numbers in Indian grouping (`en-IN`).

## Staying Aven

The owner showed another app as an example of ease. What we take is ease: few things on the screen, clear names, everything where one expects it. We do not take its name, its colours, its pictures, its icons, its special words, its texts or its exact proportions. Side lists, a formatting row, a bar over chosen words, widgets on a first page, spaces, pinned notes and key hints are used by many apps and are free to use. If a screen could be mistaken for another product's, change it.

## Looking at a finished screen

1. Is the thing one came for the clearest thing on it?
2. Is anything there that is not needed this minute?
3. More than one red thing? A shadow on something that does not float (a wider table's edge apart)?
4. Do edges line up? Are the gaps from the list above?
5. Does every icon have a name in its tip, and do they look like one family?
6. White, Paper, Dark: any word hard to read?
7. 683 px wide, and app size 150 %: anything cut off?
8. Very long names, no notes, 2,000 notes?
9. Only with the keyboard: can everything be reached and seen?
10. Do the words sound like a person?
