/* A page as it would be kept, drawn from its blocks. Nothing is fetched for it: a picture is a line that says so,
   and a link is words that lead nowhere. */

import { createElement, type ReactNode } from 'react';
import type { DocNode } from '../../shared/doc/types';

const TAG: Record<string, string> = {
  paragraph: 'p',
  bulletList: 'ul',
  orderedList: 'ol',
  taskList: 'ul',
  listItem: 'li',
  taskItem: 'li',
  blockquote: 'blockquote',
  callout: 'blockquote',
  details: 'div',
  detailsSummary: 'p',
  detailsContent: 'div',
  codeBlock: 'pre',
  tableRow: 'tr',
  tableHeader: 'th',
  tableCell: 'td',
};
const MARK: Record<string, string> = {
  bold: 'b',
  italic: 'i',
  underline: 'u',
  strike: 's',
  code: 'code',
  superscript: 'sup',
  subscript: 'sub',
  highlight: 'mark',
  link: 'span',
};

function draw(n: DocNode, key: number): ReactNode {
  if (n.type === 'text')
    return (n.marks ?? []).reduce<ReactNode>(
      (inside, m) => (MARK[m.type] ? createElement(MARK[m.type]!, { key }, inside) : inside),
      n.text,
    );
  if (n.type === 'hardBreak') return <br key={key} />;
  if (n.type === 'picture')
    return (
      <span key={key} className="preview-picture">
        (picture)
      </span>
    );
  if (n.type === 'horizontalRule') return <hr key={key} />;
  const inside = (n.content ?? []).map(draw);
  if (n.type === 'heading') return createElement(`h${Math.min(4, Number(n.attrs?.level ?? 1) + 2)}`, { key }, inside);
  if (n.type === 'table')
    return (
      <table key={key}>
        <tbody>{inside}</tbody>
      </table>
    );
  return createElement(TAG[n.type] ?? 'div', { key }, inside);
}

/** The first blocks: a long page says that there is more. */
const SHOWN = 150;

export function Preview({ blocks }: { blocks: DocNode[] }) {
  return (
    <div className="web-preview" tabIndex={0} aria-label="The page as it would be kept">
      {blocks.slice(0, SHOWN).map(draw)}
      {blocks.length > SHOWN && <p className="preview-picture">The rest is kept too.</p>}
    </div>
  );
}
