/* A table that was made wider than the page: it scrolls sideways in a frame of its own, and the page stays as it is.
   Every table stands in such a frame; only a wide one's frame scrolls. Nothing here writes the note: where a frame
   stands is only a look. */

import type { Node as PMNode, ResolvedPos } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

/** The widest a table can be made, in per cent of the page. */
export const MOST_SHARE = 500;
export const FRAME = '.table-box.wide > .table-frame';
/** What is brought into a frame's sight stands this far from its edge, clear of the shade there. */
const GAP = 20;

/** A width above the page counts only with `wide`: a table of before is held to the page, whatever it says. */
export const isWide = (table: PMNode): boolean => table.attrs.wide === true && Number(table.attrs.width) > 100;

/** Moves the frames round `el` sideways so that its cell is seen in them, or `el` itself where the cell is wider
    than the frame; with `rect`, that stretch. Of what is too wide, the left edge is seen. */
export function intoFrame(el: Element | null | undefined, rect?: { left: number; right: number }): void {
  let frame = el?.closest<HTMLElement>(FRAME);
  while (el && frame) {
    const seen = frame.getBoundingClientRect();
    const cell = el.closest('td, th')?.getBoundingClientRect();
    const at = rect ?? (cell && cell.width <= seen.width - 2 * GAP ? cell : el.getBoundingClientRect());
    const left = at.left - seen.left - GAP;
    const right = at.right - seen.right + GAP;
    if (left < 0) frame.scrollLeft += left;
    else if (right > 0) frame.scrollLeft += Math.min(right, left);
    frame = frame.parentElement?.closest<HTMLElement>(FRAME);
  }
}

/** The stretch of the window in which `el` can be seen, where it stands in a wide table; else null. */
export function seenWithin(el: Element): { left: number; right: number } | null {
  let left = -Infinity;
  let right = Infinity;
  for (let f = el.closest(FRAME); f; f = f.parentElement?.closest(FRAME) ?? null) {
    const at = f.getBoundingClientRect();
    left = Math.max(left, at.left);
    right = Math.min(right, at.right);
  }
  return right === Infinity ? null : { left, right };
}

/** Whether the point of the window at `x` is cut off by a frame that `el` stands in. */
export function cutOff(el: Element, x: number): boolean {
  const seen = seenWithin(el);
  return seen !== null && (x < seen.left || x > seen.right);
}

/** The frame of a wide table that lies under a point of the window. */
export function frameAt(view: EditorView, x: number, y: number): HTMLElement | null {
  for (const frame of view.dom.querySelectorAll<HTMLElement>(FRAME)) {
    const at = frame.getBoundingClientRect();
    if (at.height && x >= at.left && x <= at.right && y >= at.top && y <= at.bottom) return frame;
  }
  return null;
}

const inWide = ($pos: ResolvedPos): boolean => {
  for (let depth = $pos.depth; depth > 0; depth -= 1) if (isWide($pos.node(depth))) return true;
  return false;
};

/** Brings the cell the caret is in into its frame's sight; of a cell wider than the frame, the caret. */
export function bringCaret(view: EditorView): void {
  const { $head } = view.state.selection;
  if (!inWide($head)) return;
  const at = view.domAtPos($head.pos).node;
  const cell = (at instanceof Element ? at : at.parentElement)?.closest('td, th');
  const frame = cell?.closest(FRAME);
  if (!cell || !frame) return;
  const wide = cell.getBoundingClientRect().width > frame.clientWidth - 2 * GAP;
  intoFrame(cell, wide ? view.coordsAtPos($head.pos) : undefined);
}

/** The caret going into a cell out of sight takes the frame with it. A press of the mouse never moves the frame:
    what is pressed is in sight, and must not slide away from under the pointer. */
export function caretInFrame(): Plugin {
  // By what came last, not by a button's release: that one is not always heard.
  let byMouse = false;
  return new Plugin({
    props: {
      handleDOMEvents: {
        keydown: () => {
          byMouse = false;
          return false;
        },
      },
    },
    view: ({ dom }) => {
      // A press on a button beside the note (Undo, a line of a menu) is no press on the table.
      const pressed = (e: MouseEvent) => {
        byMouse = dom.contains(e.target as Node);
      };
      window.addEventListener('mousedown', pressed, true);
      return {
        update: (view, before) => {
          const { state } = view;
          if (byMouse || (state.selection.eq(before.selection) && state.doc === before.doc)) return;
          bringCaret(view);
        },
        destroy: () => window.removeEventListener('mousedown', pressed, true),
      };
    },
  });
}

/** How far pen marks on words or pictures of a table reach above it, below it and to its left. */
function overhang(table: HTMLTableElement): { top: number; bottom: number; left: number } {
  const own = table.getBoundingClientRect();
  const out = { top: 0, bottom: 0, left: 0 };
  const take = (left: number, top: number, bottom: number) => {
    out.top = Math.max(out.top, Math.ceil(own.top - top));
    out.bottom = Math.max(out.bottom, Math.ceil(bottom - own.bottom));
    out.left = Math.max(out.left, Math.ceil(own.left - left));
  };
  for (const span of table.querySelectorAll<HTMLElement>('.ink')) {
    const first = span.getClientRects()[0];
    if (!first) continue;
    const em = parseFloat(getComputedStyle(span).fontSize);
    const of = (name: string) => parseFloat(span.style.getPropertyValue(name)) * em || 0;
    take(first.left + of('--x'), first.top + of('--y'), first.top + of('--y') + of('--h'));
  }
  for (const path of table.querySelectorAll('.pic-ink path')) {
    const at = path.getBoundingClientRect();
    take(at.left - 4, at.top - 4, at.bottom + 4);
  }
  return out;
}

/** The frame of one table: its scroll bar, the shade where more lies, and room for pen marks that reach out. */
export class TableFrame {
  readonly el = document.createElement('div');
  private wide = false;
  private frame = 0;
  private sizes: ResizeObserver | null = null;

  constructor(
    private readonly box: HTMLElement,
    readonly table: HTMLTableElement,
    private readonly scrolled: () => void,
  ) {
    this.el.className = 'table-frame';
    this.el.append(table);
    this.el.addEventListener('scroll', this.onScroll);
    this.el.addEventListener('mousedown', this.onPress);
  }

  private onScroll = (): void => {
    this.scrolled();
    this.shade();
  };

  /** A press on the room made for pen marks lies over the words above or below, and is meant for them. The frame
      itself is pressed only there and on its scroll bar, which lies under all it holds. */
  private onPress = (e: MouseEvent): void => {
    if (e.target !== this.el || !this.wide) return;
    if (e.clientY > this.el.getBoundingClientRect().top + this.el.clientHeight) return;
    e.preventDefault();
    this.box.dispatchEvent(new CustomEvent<MouseEvent>('press-past', { detail: e }));
  };

  set(wide: boolean): void {
    if (wide === this.wide) return this.soon();
    this.wide = wide;
    this.box.classList.toggle('wide', wide);
    if (wide) {
      this.el.tabIndex = -1;
      this.sizes ??= new ResizeObserver(() => this.soon());
      this.sizes.observe(this.table);
      this.sizes.observe(this.box);
      this.soon();
    } else {
      this.sizes?.disconnect();
      this.el.removeAttribute('tabindex');
      this.el.removeAttribute('style');
      this.el.scrollLeft = 0;
      this.box.classList.remove('more-left', 'more-right');
    }
  }

  /** After the page is drawn: its sizes are read only then. */
  private soon(): void {
    if (!this.wide) return;
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.measure();
    });
  }

  private measure(): void {
    if (!this.wide || !this.table.offsetWidth) return;
    const { top, bottom, left } = overhang(this.table);
    const px = (v: number) => (v ? `${v}px` : '');
    const back = (v: number) => (v ? `${-v}px` : '');
    const { style } = this.el;
    if (style.paddingTop !== px(top) || style.paddingBottom !== px(bottom) || style.paddingLeft !== px(left)) {
      Object.assign(style, { paddingTop: px(top), paddingBottom: px(bottom), paddingLeft: px(left) });
      Object.assign(style, { marginTop: back(top), marginBottom: back(bottom), marginLeft: back(left) });
    }
    this.shade();
  }

  private shade(): void {
    if (!this.wide) return;
    const more = this.el.scrollWidth - this.el.clientWidth - this.el.scrollLeft;
    this.box.classList.toggle('more-left', this.el.scrollLeft > 1);
    this.box.classList.toggle('more-right', more > 1);
    this.box.style.setProperty('--table-height', `${this.table.offsetHeight}px`);
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.sizes?.disconnect();
  }
}
