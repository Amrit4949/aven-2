/* Freehand pen marks (ticks, arrows, handwriting). They are kept ON the word they
   were drawn at, inside the note, so moving, cutting, folding, undoing and saving the
   word carries them along. Nothing is measured and nothing can drift: the page itself
   draws them as part of the word (a ::before box), and no extra element enters the text.
   Points are in ems from the left of the word and the top of its letters. */

import { Mark } from '@tiptap/core';
import { maskOf, type Stroke } from '../../shared/ink/draw';

export const Ink = Mark.create({
  name: 'ink',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute('data-pen'), renderHTML: (a) => ({ 'data-pen': a.id }) },
      color: {
        default: 'red',
        parseHTML: (el) => el.getAttribute('data-pen-color') ?? 'red',
        renderHTML: (a) => ({ 'data-pen-color': a.color }),
      },
      strokes: {
        default: [],
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute('data-strokes') ?? '[]');
          } catch {
            return [];
          }
        },
        renderHTML: (a) => ({ 'data-strokes': JSON.stringify(a.strokes) }),
      },
    };
  },
  parseHTML: () => [{ tag: 'span[data-pen]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
  addMarkView() {
    return ({ mark }) => {
      const dom = document.createElement('span');
      dom.className = 'ink';
      dom.dataset.pen = mark.attrs.id as string;
      dom.dataset.penColor = mark.attrs.color as string;
      const strokes = mark.attrs.strokes as Stroke[];
      if (strokes.length) {
        const { url, box } = maskOf(strokes);
        dom.dataset.tool = strokes[0]!.tool;
        dom.style.setProperty('--ink', url);
        for (const k of ['x', 'y', 'w', 'h'] as const) dom.style.setProperty(`--${k}`, `${box[k].toFixed(3)}em`);
      }
      return { dom, contentDOM: dom };
    };
  },
});
