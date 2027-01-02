import { intoFrame } from '../../editor/plugins/wideTable';

/** Scrolls the note so that `el` stands well inside it, with `top` px at the upper edge taken by something
    that lies over the page. What is in sight already is left where it is. */
export function intoSight(el: Element | null | undefined, top = 0): void {
  const page = el?.closest('.note-scroll');
  if (!el || !page) return;
  // In a wide table it may stand off to the side.
  intoFrame(el);
  const at = el.getBoundingClientRect();
  const seen = page.getBoundingClientRect();
  if (at.top < seen.top + top + 12 || at.bottom > seen.bottom - 12)
    page.scrollTop += at.top - seen.top - seen.height / 3;
}
