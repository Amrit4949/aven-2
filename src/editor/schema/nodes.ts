import { mergeAttributes, Node } from '@tiptap/core';
import { Heading } from '@tiptap/extension-heading';
import { TableCell, TableHeader } from '@tiptap/extension-table';
import { NEW_HEIGHT, PAPERS } from '../../shared/ink/box';

import { CELL_COLOURS } from './colours';

export { CELL_COLOURS };

const cellColour = {
  fill: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-fill'),
    renderHTML: (a: Record<string, unknown>) => (a.fill ? { 'data-fill': a.fill } : {}),
  },
};
export const NoteTableCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellColour };
  },
});
export const NoteTableHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellColour };
  },
});

export const NoteHeading = Heading.extend({
  addKeyboardShortcuts: () => ({}), // see commands/registry.ts
  addAttributes() {
    return {
      ...this.parent?.(),
      folded: {
        default: false,
        parseHTML: (el) => el.hasAttribute('data-folded'),
        renderHTML: (a) => (a.folded ? { 'data-folded': '' } : {}),
      },
    };
  },
}).configure({ levels: [1, 2, 3] });

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      kind: {
        default: 'note',
        parseHTML: (el) => el.getAttribute('data-callout') ?? 'note',
        renderHTML: (a) => ({ 'data-callout': a.kind }),
      },
    };
  },
  parseHTML: () => [{ tag: 'aside[data-callout]' }, { tag: 'blockquote[data-callout]', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['aside', HTMLAttributes, 0],
});

/** A picture, a screenshot or a drawing. It sits in a line of text, so it can be in a bullet or a cell. */
export const Picture = Node.create({
  name: 'picture',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes() {
    const data = (name: string, read: (v: string) => unknown = (v) => v) => ({
      default: null as unknown,
      parseHTML: (el: HTMLElement) => {
        const v = el.getAttribute(`data-${name}`);
        return v === null ? null : read(v);
      },
      renderHTML: (a: Record<string, unknown>) =>
        a[name] === null || a[name] === undefined || a[name] === '' ? {} : { [`data-${name}`]: String(a[name]) },
    });
    return {
      id: data('id'),
      src: data('src'),
      width: data('width', Number),
      px: data('px', Number),
      caption: { ...data('caption'), default: '' },
      /** Pen marks on the picture, in thousandths of its width, so they grow and shrink with it. */
      ink: {
        ...data('ink', (v) => JSON.parse(v) as unknown),
        renderHTML: (a) => (a.ink ? { 'data-ink-marks': JSON.stringify(a.ink) } : {}),
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute('data-ink-marks') ?? 'null');
          } catch {
            return null;
          }
        },
      },
    };
  },
  parseHTML: () => [{ tag: 'span[data-picture]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes({ 'data-picture': '' }, HTMLAttributes)],
});

const chip = (name: string, attrs: string[]) =>
  Node.create({
    name,
    group: 'inline',
    inline: true,
    atom: true,
    draggable: true,
    addAttributes() {
      return Object.fromEntries(
        attrs.map((a) => [
          a,
          {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute(`data-${a}`),
            renderHTML: (x: Record<string, unknown>) =>
              x[a] === null || x[a] === undefined ? {} : { [`data-${a}`]: String(x[a]) },
          },
        ]),
      );
    },
    parseHTML: () => [{ tag: `span[data-chip="${name}"]` }],
    renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes({ 'data-chip': name }, HTMLAttributes)],
  });

export const Recording = chip('recording', ['id', 'name']);
export const Attachment = chip('attachment', ['id', 'name']);

/** A video that plays where it stands. `width` is its share of the page in per cent; null: its own size, and never
    wider than the page. */
export const Video = chip('video', ['id', 'name']).extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-width')) || null,
        renderHTML: (a: Record<string, unknown>) => (a.width ? { 'data-width': String(a.width) } : {}),
      },
    };
  },
});

/** A link to another note. It holds that note's id, so renaming the note never breaks it. */
export const NoteLink = chip('noteLink', ['id', 'title', 'anchor', 'label']).extend({
  renderHTML: ({ HTMLAttributes, node }) => [
    'span',
    mergeAttributes({ 'data-chip': 'noteLink' }, HTMLAttributes),
    String(node.attrs.label ?? node.attrs.title ?? ''),
  ],
  renderText: ({ node }) => String(node.attrs.label ?? node.attrs.title ?? ''),
});

/** A drawing box: maps, diagrams and handwriting. `height` and the points of the strokes are in thousandths of its
    width, so it fits any page and nothing in it ever moves. */
export const Drawing = Node.create({
  name: 'drawing',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      height: {
        default: NEW_HEIGHT,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-height')) || NEW_HEIGHT,
        renderHTML: (a) => ({ 'data-height': String(a.height) }),
      },
      paper: {
        default: 'blank',
        parseHTML: (el: HTMLElement) => PAPERS.find((p) => p === el.getAttribute('data-paper')) ?? 'blank',
        renderHTML: (a) => ({ 'data-paper': a.paper }),
      },
      ink: {
        default: [],
        parseHTML: (el: HTMLElement) => {
          try {
            const ink = JSON.parse(el.getAttribute('data-ink-marks') ?? '[]') as unknown;
            return Array.isArray(ink) ? ink : [];
          } catch {
            return [];
          }
        },
        renderHTML: (a) => ({ 'data-ink-marks': JSON.stringify(a.ink) }),
      },
    };
  },
  parseHTML: () => [{ tag: 'div[data-drawing]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-drawing': '' }, HTMLAttributes)],
});
