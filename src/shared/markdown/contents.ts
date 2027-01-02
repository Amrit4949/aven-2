/* A contents list in Markdown: a list of the headings, each a link to its heading where the file has such links. */

import { contentsLines, type ContentsLine } from '../doc/contents';
import type { DocNode } from '../doc/types';
import { lineStart } from './words';
import type { How, Writer } from './write';

export function writeContents(n: DocNode, w: Writer, how: How): string {
  const lines = contentsLines(w.headings, Number(n.attrs?.depth ?? 3));
  const numbered = (n.attrs?.look ?? 'numbers') === 'numbers';
  const words = (line: ContentsLine) => {
    const own = w.places.own;
    const slug = own ? w.places.heading?.(own, line.bid) : null;
    if (slug) return w.link(line.words, `#${slug}`, how);
    // The words begin the point of a list: "2)" or "#" there would be a list or a heading inside it.
    const text = w.words(line.words, how);
    return how === 'md' ? lineStart(text) : text;
  };
  if (how === 'md')
    return lines
      .map((l) => `${'    '.repeat(l.depth)}${numbered ? `${l.number.split('.').at(-1)}.` : '-'} ${words(l)}`)
      .join('\n');
  const tag = numbered ? 'ol' : 'ul';
  let out = '';
  /** How many lists are open; each has one point open. */
  let open = 0;
  for (const line of lines) {
    if (line.depth >= open) out += `<${tag}>`.repeat(line.depth + 1 - open);
    else out += `</li>${`</${tag}></li>`.repeat(open - line.depth - 1)}`;
    open = line.depth + 1;
    out += `<li>${words(line)}`;
  }
  return open ? `${out}</li>${`</${tag}></li>`.repeat(open - 1)}</${tag}>` : '';
}
