/* What is left of pasted HTML once a browser has read it: elements, their attributes and words. The window
   makes it from a DOMParser document, which runs no script and loads nothing; a test makes it by itself. */

export interface El {
  tag: string;
  attrs: Record<string, string>;
  kids: Html[];
}
/** An element, or words as they stand between two tags. Comments are not kept. */
export type Html = El | string;

export const isEl = (n: Html): n is El => typeof n !== 'string';

/** "font-weight: 600; mso-list: l0 level1" as a lookup by name, both in small letters but for the value's case. */
export function styleOf(el: El): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (el.attrs.style ?? '').split(';')) {
    const at = part.indexOf(':');
    if (at > 0) out[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
  }
  return out;
}

export const hasClass = (el: El, name: string): boolean => (el.attrs.class ?? '').split(/\s+/).includes(name);

/** The words of an element and all in it, as they stand. */
export function textOf(n: Html): string {
  if (!isEl(n)) return n;
  if (n.tag === 'br') return '\n';
  return n.kids.map(textOf).join('');
}

export function find(n: Html, test: (el: El) => boolean): El | null {
  if (!isEl(n)) return null;
  if (test(n)) return n;
  for (const k of n.kids) {
    const found = find(k, test);
    if (found) return found;
  }
  return null;
}
