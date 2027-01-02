/* What can be done to a run of words. Colours are stored as names, never as hex,
   so every theme can draw them well and an old colour never looks wrong. */

import { Mark, mergeAttributes } from '@tiptap/core';
import { Underline } from '@tiptap/extension-underline';
import { Highlight } from '@tiptap/extension-highlight';
import { TextStyle } from '@tiptap/extension-text-style';

export const PEN_COLOURS = ['red', 'blue', 'green', 'yellow', 'ink'] as const;
export const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;
export const TEXT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32] as const;
const BASE_SIZE = 16;

const named = (attribute: string, allowed: readonly string[], fallback: string | null) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(attribute);
    return v && allowed.includes(v) ? v : fallback;
  },
});

export const NoteUnderline = Underline.extend({
  addAttributes() {
    return {
      color: { ...named('data-line', PEN_COLOURS, null), renderHTML: (a) => (a.color ? { 'data-line': a.color } : {}) },
    };
  },
});

export const NoteHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: { ...named('data-hl', HIGHLIGHTS, 'yellow'), renderHTML: (a) => ({ 'data-hl': a.color ?? 'yellow' }) },
    };
  },
}).configure({ multicolor: true });

/** A ring drawn round words: what the pen leaves when an answer is circled. */
export const Ring = Mark.create({
  name: 'ring',
  inclusive: false,
  addAttributes() {
    return {
      color: { ...named('data-ring', PEN_COLOURS, 'red'), renderHTML: (a) => ({ 'data-ring': a.color ?? 'red' }) },
    };
  },
  parseHTML: () => [{ tag: 'span[data-ring]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', HTMLAttributes, 0],
});

/** Text size and colour. The size is kept against a 16 px page, so the note's own text size scales it. */
export const NoteTextStyle = TextStyle.extend({
  /* TipTap takes a span for this mark only if it has a style. A colour or a size of ours is said by data-ink and
     data-size, and the styles added for other programs are taken off before our own HTML is read back: without
     these rules a letter colour was lost in every copy. */
  parseHTML() {
    return [...(this.parent?.() ?? []), { tag: 'span[data-ink]' }, { tag: 'span[data-size]' }];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      size: {
        default: null,
        parseHTML: (el) => {
          const own = Number(el.getAttribute('data-size'));
          if (own) return own;
          const px = /^([\d.]+)px$/.exec(el.style.fontSize)?.[1];
          const pt = /^([\d.]+)pt$/.exec(el.style.fontSize)?.[1];
          const n = Math.round(px ? Number(px) : pt ? (Number(pt) * 4) / 3 : 0);
          return n >= 8 && n <= 72 && n !== BASE_SIZE ? n : null;
        },
        renderHTML: (a) =>
          a.size
            ? { 'data-size': a.size, style: `font-size: calc(var(--note-size, 16px) * ${Number(a.size) / BASE_SIZE})` }
            : {},
      },
      color: {
        ...named('data-ink', ['red', 'blue', 'green', 'purple', 'orange', 'grey'], null),
        renderHTML: (a) => (a.color ? { 'data-ink': a.color } : {}),
      },
    };
  },
});

export const Comment = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-comment'),
        renderHTML: (a) => ({ 'data-comment': a.id }),
      },
    };
  },
  parseHTML: () => [{ tag: 'span[data-comment]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'has-comment' }), 0],
});
