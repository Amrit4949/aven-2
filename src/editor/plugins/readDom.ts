/* Pasted HTML read by the browser into a tree of plain objects. A DOMParser document runs no script and loads
   nothing: no picture of it is asked from the web. */

import type { El, Html } from '../../shared/paste/tree';

/** An element of such a document, and all in it, as the tree. */
export function treeOf(root: Element): El {
  const read = (node: Node, depth: number): Html | null => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as Element;
    const attrs: Record<string, string> = {};
    for (const a of el.attributes) attrs[a.name.toLowerCase()] = a.value;
    // A page nested a thousand deep keeps its words.
    const kids =
      depth > 200
        ? [el.textContent ?? '']
        : [...el.childNodes].map((k) => read(k, depth + 1)).filter((k) => k !== null);
    return { tag: el.localName.toLowerCase(), attrs, kids };
  };
  return read(root, 0) as El;
}

export const readDom = (html: string): El => treeOf(new DOMParser().parseFromString(html, 'text/html').body);
