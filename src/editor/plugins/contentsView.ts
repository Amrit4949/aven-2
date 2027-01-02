/* The contents list: a block that keeps only how it looks, and shows the headings of the note, made from them every
   time they change. A press on a line goes to its heading; with the "folds" look each Large heading's line folds the
   lines under it away, for this visit only. Nothing here writes the note. */

import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView, type NodeView } from '@tiptap/pm/view';
import { CONTENTS_LOOKS, contentsLines, topHeadings, type ContentsLine } from '../../shared/doc/contents';
import type { Heading } from '../../shared/doc/headings';
import type { DocNode } from '../../shared/doc/types';
import { CELL_COLOURS, LETTER_COLOURS } from '../schema/colours';

export const EMPTY = 'The headings of this note will be listed here';

/** What the menu of a contents list is asked for: by its ⋯, a right press, or the menu key. */
export interface ContentsMenuRequest {
  pos: number;
  x: number;
  y: number;
  byKey: boolean;
}

declare module '@tiptap/core' {
  interface Storage {
    contents: { go: ((bid: string) => void) | null };
  }
}

/** A press on a line is told to `go`, until the answer is called. */
export function onContentsLine(editor: Editor, go: (bid: string) => void): () => void {
  editor.storage.contents.go = go;
  return () => {
    editor.storage.contents.go = null;
  };
}

interface Lists {
  /** The heading blocks at the top of the note: the same ones, the same lines. */
  from: PMNode[];
  /** Null while there is no list to show them. */
  headings: Heading[] | null;
  set: DecorationSet;
}
const key = new PluginKey<Lists>('contents');

/** Reads the headings only where they are not the blocks they were, and marks each list with them. */
function read(doc: PMNode, before?: Lists): Lists {
  const from: PMNode[] = [];
  doc.forEach((node) => {
    if (node.type.name === 'heading') from.push(node);
  });
  const places: number[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'contents') places.push(pos);
    return !node.isTextblock;
  });
  const same = before && from.length === before.from.length && from.every((n, i) => n === before.from[i]);
  // Without a list nothing is made from them.
  const headings = !places.length
    ? null
    : ((same ? before.headings : null) ??
      topHeadings({ type: 'doc', content: from.map((n) => n.toJSON() as DocNode) }));
  const set = DecorationSet.create(
    doc,
    places.map((pos) => Decoration.node(pos, pos + 1, {}, { headings })),
  );
  return { from, headings, set };
}

/** The headings a list shows, as they stand now. */
export const listedHeadings = (editor: Editor): Heading[] => key.getState(editor.state)?.headings ?? [];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, words = ''): HTMLElementTagNameMap[K] => {
  const made = document.createElement(tag);
  made.className = name;
  if (words) made.textContent = words;
  return made;
};

const named = (button: HTMLButtonElement, name: string) => {
  button.type = 'button';
  button.setAttribute('aria-label', name);
  button.dataset.tip = name;
};

function contentsView(
  editor: Editor,
  first: PMNode,
  view: EditorView,
  getPos: () => number | undefined,
  deco: readonly Decoration[],
): NodeView {
  const dom = el('nav', 'contents');
  dom.contentEditable = 'false';
  dom.setAttribute('aria-label', 'Contents');
  const list = el('div', 'contents-lines');
  const more = el('button', 'contents-more', '···');
  named(more, 'Contents options');
  dom.append(list, more);
  /** The Large headings opened in this visit, in the look "folds". */
  const opened = new Set<string>();
  let node = first;
  let headings: Heading[] = [];
  let byKey = false;

  const draw = () => {
    const look = CONTENTS_LOOKS.find((l) => l === node.attrs.look) ?? 'numbers';
    const { depth, fill, ink } = node.attrs as { depth: number; fill: string | null; ink: string | null };
    dom.dataset.look = look;
    for (const [name, value] of [
      ['fill', fill],
      ['ink', ink],
    ] as const)
      if (value) dom.dataset[name] = value;
      else delete dom.dataset[name];
    const lines = contentsLines(headings, depth);
    // Only where something can be done: in a note only shown, the lines are words.
    const presses = view.editable || Boolean(editor.storage.contents.go);
    more.hidden = !view.editable;
    const folds = look === 'folds';
    const row = (line: ContentsLine) => {
      const at = el('div', 'contents-line');
      at.style.setProperty('--depth', String(line.depth));
      const under = folds && line.level === 1 && lines.some((l) => l.under === line.bid);
      if (under) {
        const arrow = el('button', `contents-fold${opened.has(line.bid) ? ' is-open' : ''}`);
        const open = opened.has(line.bid);
        named(arrow, `${open ? 'Hide' : 'Show'} the headings under ${line.words}`);
        arrow.setAttribute('aria-expanded', String(open));
        arrow.addEventListener('click', () => {
          if (!opened.delete(line.bid)) opened.add(line.bid);
          draw();
        });
        at.append(arrow);
      } else at.append(el('span', 'contents-mark', look === 'numbers' ? line.number : look === 'bullets' ? '•' : ''));
      const words = el(presses ? 'button' : 'span', 'contents-go', line.words);
      if (words instanceof HTMLButtonElement) {
        words.type = 'button';
        words.addEventListener('click', () => editor.storage.contents.go?.(line.bid));
      }
      at.append(words);
      return at;
    };
    const shown = lines.filter((l) => !folds || !l.under || opened.has(l.under));
    list.replaceChildren(...(lines.length ? shown.map(row) : [el('p', 'contents-empty', EMPTY)]));
  };

  const take = (list: readonly Decoration[]): Heading[] =>
    (list.find((d) => 'headings' in d.spec)?.spec.headings as Heading[] | undefined) ?? topHeadings(view.state.doc.toJSON() as DocNode); // prettier-ignore

  const ask = (x: number, y: number) => {
    const pos = getPos();
    if (pos === undefined) return;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    const detail: ContentsMenuRequest = { pos, x, y, byKey };
    byKey = false;
    view.dom.dispatchEvent(new CustomEvent('contents-menu', { detail }));
  };
  dom.addEventListener('pressed-by-key', () => {
    byKey = true;
  });
  dom.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    ask(e.clientX, e.clientY);
  });
  more.addEventListener('click', () => {
    const at = more.getBoundingClientRect();
    ask(at.left, at.bottom);
  });

  headings = take(deco);
  draw();
  return {
    dom,
    update: (next, list) => {
      if (next.type.name !== 'contents') return false;
      const now = take(list);
      const changed = next.attrs !== node.attrs || now !== headings;
      node = next;
      headings = now;
      if (changed) draw();
      return true;
    },
    // A press on a line or an arrow is its own; anywhere else on the block chooses it.
    stopEvent: (e) => Boolean((e.target as Element).closest?.('button')),
    ignoreMutation: () => true,
  };
}

const data = (name: string, read: (v: string | null) => unknown) => ({
  default: read(null),
  parseHTML: (element: HTMLElement) => read(element.getAttribute(`data-${name}`)),
  renderHTML: (a: Record<string, unknown>) => (a[name] ? { [`data-${name}`]: String(a[name]) } : {}),
});
const oneOf = (all: readonly string[], otherwise: string | null) => (v: string | null) =>
  all.find((a) => a === v) ?? otherwise;

export const Contents = Node.create<object, { go: ((bid: string) => void) | null }>({
  name: 'contents',
  group: 'block',
  atom: true,
  draggable: true,
  addStorage: () => ({ go: null }),
  addAttributes: () => ({
    look: data('look', oneOf(CONTENTS_LOOKS, 'numbers')),
    depth: data('depth', (v) => (v === '1' || v === '2' ? Number(v) : 3)),
    fill: data('fill', oneOf(CELL_COLOURS, null)),
    ink: data('ink', oneOf(LETTER_COLOURS, null)),
  }),
  parseHTML: () => [{ tag: 'nav[data-contents]' }],
  renderHTML: ({ HTMLAttributes }) => ['nav', mergeAttributes({ 'data-contents': '' }, HTMLAttributes)],
  addNodeView() {
    return ({ editor, node, view, getPos, decorations }) =>
      contentsView(editor, node, view, getPos as () => number | undefined, decorations as readonly Decoration[]);
  },
  addProseMirrorPlugins: () => [
    new Plugin<Lists>({
      key,
      state: {
        init: (_, s) => read(s.doc),
        apply: (tr, old) => (tr.docChanged ? read(tr.doc, old) : old),
      },
      props: { decorations: (s) => key.getState(s)?.set },
    }),
  ],
});
