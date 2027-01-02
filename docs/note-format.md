# What a note can hold

A note is one ProseMirror document, kept as JSON in `notes.doc`. The list of kinds is `noteSchema()` in `src/editor/schema/index.ts`; the editor refuses anything else. Colours are kept as names, never as hex, so each theme can draw them well.

## Marks on words

| Mark | Attributes | Looks like |
| --- | --- | --- |
| `bold`, `italic`, `strike`, `code`, `superscript`, `subscript` | | |
| `underline` | `color`: red, blue, green, yellow, ink, or null | a line; coloured when it came from the pen |
| `highlight` | `color`: yellow, green, blue, pink, orange | |
| `textStyle` | `size` (px on a 16 px page), `color`: red, blue, green, purple, orange, grey | the note's own text size scales it |
| `link` | `href` (http, https, mailto) | |
| `ring` | `color` | a loop round the words |
| `ink` | `id`, `color`, `strokes` | free pen marks tied to this word |
| `comment` | `id` | the row in `comments` |

A stroke is `{ tool: 'pen' | 'highlighter', size: 1 | 2 | 3, pts }`. `pts` is packed by `packPoints` (running differences, base64). On words: ems from the left of the word and the top of its letters, in hundredths. On a picture: thousandths of the picture's width, in tenths, with its own `color`.

## Blocks

| Block | Attributes | Content |
| --- | --- | --- |
| `paragraph` | `bid` | words |
| `heading` | `bid`, `level` 1 to 3, `folded` (how it starts; only notes of before phase 05 say yes, and folding writes nothing: see the setting `folds`) | words |
| `bulletList`, `orderedList`, `listItem` | | blocks |
| `taskList`, `taskItem` | `checked` | blocks |
| `blockquote` | `bid` | blocks |
| `callout` | `bid`, `kind`: note, tip, warning, question | blocks |
| `details` with `detailsSummary` and `detailsContent` | `bid` | a question, and its hidden answer. Whether it is open is not kept (notes written before phase 05 may hold `open`, which is not read) |
| `codeBlock` | `bid`, `language` | plain text |
| `table`, `tableRow`, `tableHeader`, `tableCell` | `bid`, `width` (the table's share of the page in per cent; null is the whole page), `wide`; cells `colspan`, `rowspan`, `colwidth`, `fill` | blocks |
| `horizontalRule` | | |
| `contents` | `bid`, `look`: numbers, bullets, folds; `depth` 1 to 3 (down to Large, Medium or Small headings); `fill`: a cell colour's name or null; `ink`: a letter colour's name or null | none: its lines are made from the headings at the top of the note every time, and are never kept, searched, counted or sent to the helper |
| `drawing` | `bid`, `height`, `paper`: blank, ruled, grid; `ink`: strokes | none: a drawing box, dragged, cut and copied as a whole |

The strokes of a `drawing` are `{ tool, size, color, pts }` as on a picture: `pts` in thousandths of the box's width, in tenths; `height` is in the same thousandths. So a box fits any page and nothing in it ever moves. One em of line width is 22 of the thousand (`UNIT` in `src/shared/ink/box.ts`).

`bid` is a short id that a link can point at and a merge can match. A `details` with the `bid` `old-page` holds the pictures of an old page with its pen marks (phase 03). `colwidth` numbers are weights. A table is as wide as the page or less, whatever its `width` says, unless it has `wide: true`: then `width` is above 100, at most 500, and it scrolls in its own frame. A table that was never made wider has no `wide` at all.

## In a line of words

| Item | Attributes |
| --- | --- |
| `picture` | `id` (file), `width` in percent, `px`, `caption`, `ink`; `src` the web address of a picture from the web: alone until it is got (a chip), and kept beside `id` afterwards |
| `recording`, `attachment` | `id` (file), `name`. A recording is shown as a player, an attachment as a chip |
| `video` | `id` (file), `name`, `width` in per cent (null: its own size, never wider than the page). It plays where it stands. Its length and picture size stand in the file's row (`seconds`, `width`, `height`), written once by the window as it was taken in; its first picture is drawn from the file, and not kept |
| `noteLink` | `id` of the note, `title` as it was, `anchor` (the `bid` of a heading; from the old app, its words), `label` |
| `hardBreak` | |

## Rules

- `readFacts(doc)` is the only place that reads words out of a note. A new kind must be added there.
- The page look (`width`, `paper`, `font`, `size`, `spacing`, `room`) is beside the document in `notes.page`, not in it. A note without `size` is drawn at 16 px. `spacing` is the letter spacing in hundredths of an em: 2, 4, 6 or 8; a note without it has the usual. `room` is `more` (blocks set further apart) or not there (as usual). A new note has `size` written into it, 17 unless another usual size is chosen, and `room` `more` unless "Usual" is.
- Old readers must survive new kinds: before a new kind is used, the version that can read it is released.
