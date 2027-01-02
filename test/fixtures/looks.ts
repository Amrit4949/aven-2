/* A made-up note that holds every look a note can have (docs/note-format.md), in every kind of place. The tests of
   copy and paste move it about and compare it. */

import type { DocMark, DocNode } from '../../src/shared/doc/types';

const t = (text: string, ...marks: DocMark[]): DocNode => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const node = (type: DocNode['type'], attrs: Record<string, unknown> | null, ...content: DocNode[]): DocNode => ({
  type,
  ...(attrs ? { attrs } : {}),
  ...(content.length ? { content } : {}),
});

const m = (type: DocMark['type'], attrs?: Record<string, unknown>): DocMark => (attrs ? { type, attrs } : { type });
const hl = (color: string) => m('highlight', { color });
const colour = (color: string, size: number | null = null) => m('textStyle', { size, color });
const address = m('link', {
  href: 'https://example.org/page',
  target: '_blank',
  rel: 'noopener noreferrer nofollow',
  class: null,
  title: null,
});

/** One run of words for each look, and for looks that are often worn together. */
export const EVERY_LOOK: DocNode[] = [
  t('plain, '),
  t('bold', m('bold')),
  t(', '),
  t('italic', m('italic')),
  t(', '),
  t('underlined', m('underline', { color: null })),
  t(', '),
  t('red line', m('underline', { color: 'red' })),
  t(', '),
  t('struck', m('strike')),
  t(', '),
  t('yellow', hl('yellow')),
  t(' '),
  t('green', hl('green')),
  t(' '),
  t('blue', hl('blue')),
  t(' '),
  t('pink', hl('pink')),
  t(' '),
  t('orange', hl('orange')),
  t(', '),
  t('Key term', m('bold'), hl('yellow')),
  t(': meaning, '),
  t('coloured', colour('blue')),
  t(', '),
  t('large', colour(null as never, 24)),
  t(', '),
  t('both', m('bold'), colour('red', 20)),
  t(', x'),
  t('2', m('superscript')),
  t(' and H'),
  t('2', m('subscript')),
  t('O, '),
  t('code', m('code')),
  t(', '),
  t('a link', address),
  t(', '),
  t('ringed', m('ring', { color: 'green' })),
  t(', अनुच्छेद '),
  t('राज्य', m('bold'), hl('pink')),
  t('.'),
];

const line = (words: string): DocNode => p(t(`${words} `), t('bold', m('bold')), t(' '), t('green', hl('green')), t(' '), t('blue letters', colour('blue'))); // prettier-ignore

export const EVERY_PLACE: DocNode[] = [
  p(...EVERY_LOOK),
  node('heading', { level: 2, folded: false }, t('A heading with '), t('bold', m('bold')), t(' and '), t('pink', hl('pink')), t(' and '), t('red', colour('red'))), // prettier-ignore
  node('bulletList', null, node('listItem', null, line('In a point'), node('orderedList', { start: 3, type: null }, node('listItem', null, line('Numbered'))))), // prettier-ignore
  node('taskList', null, node('taskItem', { checked: true }, line('Ticked'))),
  node('blockquote', null, line('Quoted')),
  node('callout', { kind: 'tip' }, line('A tip')),
  node(
    'details',
    null,
    node('detailsSummary', null, t('Question '), t('bold', m('bold')), t(' '), t('orange', hl('orange'))),
    node('detailsContent', null, line('Answer')),
  ),
  node(
    'table',
    { width: 70 },
    node('tableRow', null, node('tableHeader', { fill: 'green', colwidth: [200] }, line('Head')), node('tableHeader', { fill: null, colwidth: [100] }, p(t('H2')))), // prettier-ignore
    node('tableRow', null, node('tableCell', { fill: 'yellow', colwidth: [200] }, line('Cell')), node('tableCell', { fill: null, colwidth: [100] }, p())), // prettier-ignore
  ),
  node('codeBlock', { language: 'python' }, t('x = "**not bold**"  # ==nor this==')),
  p(t('Before the rule.')),
  node('horizontalRule', null),
  p(),
  p(t('Two  spaces,  and words with signs: **stars** and ==equals== typed as they are.')),
  p(t('The end.')),
];

/** The runs of words with their looks, in order: what "every look came through" means. */
export function runs(content: DocNode[]): string[] {
  const out: string[] = [];
  const visit = (n: DocNode) => {
    if (n.type === 'text') {
      const looks = (n.marks ?? [])
        .map((mark) => {
          const attrs = Object.entries(mark.attrs ?? {}).filter(([, v]) => v !== null && v !== undefined);
          const kept = mark.type === 'link' ? attrs.filter(([k]) => k === 'href') : attrs;
          return `${mark.type}${kept.length ? `(${kept.map(([, v]) => String(v)).join(' ')})` : ''}`;
        })
        .sort();
      out.push(`${n.text}|${looks.join('+')}`);
    }
    (n.content ?? []).forEach(visit);
  };
  content.forEach(visit);
  return out;
}
