/* A block of a note as Markdown for an AI app: the writer of the Drive copy (`shared/markdown/write.ts`), but that
   what Markdown has no sign for stands as a small tag, which `read.ts` turns back. So a colour, a size, a line under
   the words, a comment, a link to a note and a picture come back as they went. What cannot come back is shown for what
   it is, and `survives.ts` says so before an app writes over it. */

import type { DocMark, DocNode } from '../doc/types';
import { html, markdown } from '../markdown/words';
import { both, levelOf, written, Writer, type How, type MarkWriter, type NodeWriter } from '../markdown/write';

/** How long a recording is, as "12:03", or null where that is not known. */
export type Length = (fileId: string) => string | null;

const attr = (name: string, value: unknown): string =>
  value === null || value === undefined || value === '' ? '' : ` ${name}="${html(String(value))}"`;

/** An address that stands as it is between the signs of a link, and comes back the same. */
const PLAIN_ADDRESS = /^(https?:\/\/|mailto:|aven-picture:)[^\s()<>\\"`]+$/;
const link: MarkWriter = (inside, mark, how) => {
  const href = String(mark.attrs?.href ?? '');
  return how === 'md' && PLAIN_ADDRESS.test(href) ? `[${inside}](${href})` : `<a href="${html(href)}">${inside}</a>`;
};
const textStyle: MarkWriter = (inside, mark) => {
  const colour = attr('style', mark.attrs?.color ? `color:${String(mark.attrs.color)}` : null);
  const size = attr('data-size', mark.attrs?.size);
  return colour || size ? `<span${colour}${size}>${inside}</span>` : inside;
};
const coloured =
  (name: string, plain: string | null) =>
  (inside: string, mark: DocMark): string => {
    const colour = mark.attrs?.color;
    return `<${name}${attr('data-color', colour === plain ? null : colour)}>${inside}</${name}>`;
  };

const MARKS: Partial<Record<string, MarkWriter>> = {
  link,
  underline: coloured('u', null),
  highlight: coloured('mark', 'yellow'),
  textStyle,
  ring: (inside, mark) => `<span data-ring="${html(String(mark.attrs?.color ?? 'red'))}">${inside}</span>`,
  comment: (inside, mark) => `<span data-comment="${html(String(mark.attrs?.id ?? ''))}">${inside}</span>`,
};

const picture = both((n, w, how) => {
  const a = n.attrs ?? {};
  const caption = String(a.caption ?? '');
  const id = a.id ? String(a.id) : '';
  const extra = Boolean(a.width || a.px || (id && a.src) || (Array.isArray(a.ink) && a.ink.length));
  const place = id ? `aven-picture:${id}` : String(a.src ?? '');
  if (!extra && how === 'md' && PLAIN_ADDRESS.test(place))
    return `![${w.words(caption, how).replace(/\s+/g, ' ')}](${place})`;
  const ink = Array.isArray(a.ink) && a.ink.length ? ' data-ink="pen marks"' : '';
  return `<img data-picture="${html(id)}"${attr('data-src', a.src)}${attr('data-width', a.width)}${attr('data-px', a.px)}${ink} alt="${html(caption)}">`;
});

const nodes = (length: Length): Partial<Record<string, NodeWriter>> => ({
  // An address that is only words stays words: written as "<…>" it would come back as a link.
  text: {
    md: (n) => markdown(n.text ?? '', true).replace(/\r\n?|\n/g, '  \n'),
    html: written.nodes.text.html,
  },
  heading: {
    md: (n, w) => {
      const words = w.inline(n.content, 'md').trim().replace(/ *\n/g, '<br>');
      return `${'#'.repeat(levelOf(n))} ${words.replace(/(^|\s)(#+)$/, '$1\\$2')}`.trimEnd();
    },
    html: (n, w) => `<h${levelOf(n)}>${w.inline(n.content, 'html')}</h${levelOf(n)}>`,
  },
  // The reader takes this line with the same reader as all words, so it is written as Markdown.
  detailsSummary: both((n, w) => `<summary>${w.inline(n.content, 'md')}</summary>`),
  drawing: both(() => '[A drawing]'),
  contents: both(() => '[A contents list]'),
  picture,
  attachment: both((n, w, how: How) => `<span data-file="${html(String(n.attrs?.id ?? ''))}">${w.words(String(n.attrs?.name ?? ''), how)}</span>`), // prettier-ignore
  recording: both((n, w, how: How) => {
    const long = length(String(n.attrs?.id ?? ''));
    return `<span data-recording="${html(String(n.attrs?.id ?? ''))}"${attr('data-length', long)}>${w.words(String(n.attrs?.name ?? 'Recording'), how)}</span>`;
  }),
  // Said, so that an app knows a video stands there; it cannot write one (read.ts).
  video: both((n, w, how: How) => {
    const long = length(String(n.attrs?.id ?? ''));
    return `<span data-video="a video"${attr('data-length', long)}>${w.words(String(n.attrs?.name ?? 'Video'), how)}</span>`;
  }),
  noteLink: both((n: DocNode, w, how: How) => {
    const a = n.attrs ?? {};
    const name = String(a.label ?? a.title ?? '') || 'Untitled';
    const title = a.label === null || a.label === undefined ? '' : attr('data-title', a.title);
    return `<a data-note="${html(String(a.id ?? ''))}"${title}${attr('data-anchor', a.anchor)}${attr('data-label', a.label)}>${w.words(name, how)}</a>`;
  }),
});

class AppWriter extends Writer {
  constructor(length: Length) {
    super({ file: () => null, note: () => null });
    this.nodes = { ...written.nodes, ...nodes(length) };
    this.markWriters = { ...written.marks, ...MARKS };
  }
  // Spaces at the ends of a mark stay in it, written as its tag: an app writes a block back as it was.
  protected override marked(before: string, mark: DocMark, inside: string, how: How, next?: DocNode): string {
    const write = this.markWriters[mark.type];
    if (!write || mark.type === 'code' || inside === inside.trim() || !inside.trim())
      return super.marked(before, mark, inside, how, next);
    return before + write(inside, mark, 'html', this, { before: '', after: '' });
  }
  // A chip is a tag of its own here, which may stand inside a link.
  protected override ownLink(): boolean {
    return false;
  }
}

export function writeBlock(node: DocNode, length: Length = () => null): string {
  return new AppWriter(length).write(node, 'md');
}
