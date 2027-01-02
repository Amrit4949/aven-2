/* A note as Markdown, for people: the copy in Drive, and later export. Nothing is ever read back from it.

   Rules:
     - no word is lost: what Markdown has no sign for is written as words or as plain HTML
     - each mark and each block has its writer in a `Record`, so that a new kind without one does not compile
     - inside a table with merged cells and in the visible line of a hidden answer a reader knows only HTML, so
       each kind can be written in both ways */

import { topHeadings } from '../doc/contents';
import type { Heading } from '../doc/headings';
import type { DocMark, DocNode, MarkName, NodeName, NoteDoc } from '../doc/types';
import { drawingSvg } from '../ink/svg';
import { writeContents } from './contents';
import { addressOf, endsWithLetter, html, lineStart, markdown, placeOf, startsWithLetter } from './words';

export interface Remark {
  id: string;
  quote: string;
  text: string;
  doneAt: number | null;
}
export interface Head {
  title: string;
  notebook: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}
export interface MarkdownPlaces {
  /** Where a picture, recording or document lies, seen from this note. Null: it is not there. */
  file: (id: string) => string | null;
  /** Where another note lies, seen from this one. Null: it has no file. */
  note: (id: string) => string | null;
  /** The note that is written: a link to one of its own headings is only the words after "#". */
  own?: string;
  /** What stands after "#" for a heading a link names (`anchors.ts`). Null: no such heading. */
  heading?: (noteId: string, anchor: string) => string | null;
  /** Told each drawing of the note as SVG, the first is 1. Answers where that picture will lie. */
  drawing?: (svg: string, n: number) => string;
  head?: Head;
  comments?: Remark[];
}

export type How = 'md' | 'html';
interface Run {
  node: DocNode;
  marks: DocMark[];
}

interface Part {
  n: DocNode;
  text: string;
}

/** The outermost first. */
const ORDER: MarkName[] = [
  'link',
  'comment',
  'ring',
  'highlight',
  'bold',
  'italic',
  'strike',
  'underline',
  'textStyle',
  'superscript',
  'subscript',
  'ink',
  'code',
];
const COLOURS = ['red', 'blue', 'green', 'purple', 'orange', 'grey'];
/** A break inside a line of words. In Markdown two spaces and a new line. */
const BREAK: Record<How, string> = { md: '  \n', html: '<br>' };

/** What stands right before and right after the words of a mark; empty at the ends of a line. */
interface Beside {
  before: string;
  after: string;
}
export type MarkWriter = (inside: string, mark: DocMark, how: How, w: Writer, beside: Beside) => string;
const tag =
  (name: string): MarkWriter =>
  (inside) =>
    `<${name}>${inside}</${name}>`;
/** Signs count only beside a letter, or between a space and any other sign: "**Q1.** x", but not "**Q1.**x". Where
    they would not, the same is said with a tag. */
const signs =
  (sign: string, name: string): MarkWriter =>
  (inside, _mark, how, _w, { before, after }) => {
    const opens = startsWithLetter(inside) || (!/^[*~=`]/.test(inside) && /^\s?$/.test(before));
    const closes = endsWithLetter(inside) || (!/[*~=`]$/.test(inside) && /^\s?$/.test(after));
    return how === 'md' && opens && closes ? sign + inside + sign : `<${name}>${inside}</${name}>`;
  };

const MARKS: Record<MarkName, MarkWriter> = {
  bold: signs('**', 'b'),
  italic: signs('*', 'i'),
  strike: signs('~~', 's'),
  underline: tag('u'),
  superscript: tag('sup'),
  subscript: tag('sub'),
  highlight: (inside, _mark, how) => (how === 'md' ? `==${inside}==` : `<mark>${inside}</mark>`),
  code: (inside, _mark, how) => (how === 'md' ? inside : `<code>${inside}</code>`),
  textStyle: (inside, mark) => {
    const colour = COLOURS.find((c) => c === mark.attrs?.color);
    return colour ? `<span style="color:${colour}">${inside}</span>` : inside;
  },
  ring: (inside, mark) => `<span title="ringed in ${penName(mark)}">${inside}</span>`,
  ink: (inside) => `<span title="pen marks">${inside}</span>`,
  link: (inside, mark, how) => {
    const href = addressOf(String(mark.attrs?.href ?? ''));
    if (!href) return inside;
    return how === 'md' ? `[${inside}](${href})` : `<a href="${html(href)}">${inside}</a>`;
  },
  comment: (inside, mark, _how, w) => inside + w.remarkSign(String(mark.attrs?.id ?? '')),
};
const penName = (mark: DocMark) => ['red', 'blue', 'green', 'yellow'].find((c) => c === mark.attrs?.color) ?? 'black';

export type NodeWriter = Record<How, (n: DocNode, w: Writer) => string>;
export const both = (write: (n: DocNode, w: Writer, how: How) => string): NodeWriter => ({
  md: (n, w) => write(n, w, 'md'),
  html: (n, w) => write(n, w, 'html'),
});
const wrap =
  (name: string, more: (n: DocNode) => string = () => '') =>
  (n: DocNode, w: Writer): string =>
    `<${name}${more(n)}>${w.blocks(n.content, 'html')}</${name}>`;
/** A recording or a file is a link with its name; `before` says what it is where the name may not. */
const chip = (fallback: string, before = ''): NodeWriter =>
  both((n, w, how) => {
    const name = `${before}${String(n.attrs?.name ?? '') || fallback}`;
    return w.anchor(name, w.places.file(String(n.attrs?.id ?? '')), how);
  });
const listOf = (first: (item: DocNode, i: number, list: DocNode) => string) => (n: DocNode, w: Writer) =>
  (n.content ?? [])
    .map((item, i) => {
      const lead = first(item, i, n);
      return indented(w.itemBody(item), lead, ' '.repeat(/^[-\d.]+ /.exec(lead)?.[0].length ?? 2));
    })
    .join('\n');
const startOf = (n: DocNode) => {
  const start = Number(n.attrs?.start ?? 1);
  return Number.isInteger(start) && start >= 0 && start < 1e8 ? start : 1;
};
const span = (n: DocNode, name: string) => (Number(n.attrs?.[name]) > 1 ? ` ${name}="${Number(n.attrs?.[name])}"` : '');
const cell = (name: string): NodeWriter => ({
  md: (n, w) => w.cellWords(n),
  html: wrap(name, (n) => span(n, 'colspan') + span(n, 'rowspan')),
});
const quoted = (text: string) => indented(text, '> ', '> ');

const NODES: Record<NodeName, NodeWriter> = {
  doc: both((n, w, how) => {
    w.headings = topHeadings(n);
    return w.blocks(n.content, how);
  }),
  text: {
    md: (n, w) => markdown(n.text ?? '', w.inLink).replace(/\r\n?|\n/g, BREAK.md),
    html: (n) => html(n.text ?? '').replace(/\r\n?|\n/g, BREAK.html),
  },
  hardBreak: both((_n, _w, how) => BREAK[how]),
  paragraph: {
    md: (n, w) => lines(w.inline(n.content, 'md')),
    html: (n, w) => `<p>${w.inline(n.content, 'html')}</p>`,
  },
  heading: {
    md: (n, w) => {
      const words = w.inline(n.content, 'md').trim().replace(/ *\n/g, '<br>');
      return `${'#'.repeat(levelOf(n) + 1)} ${words.replace(/(^|\s)(#+)$/, '$1\\$2')}`.trimEnd();
    },
    html: (n, w) => `<h${levelOf(n) + 1}>${w.inline(n.content, 'html')}</h${levelOf(n) + 1}>`,
  },
  bulletList: { md: listOf(() => '- '), html: wrap('ul') },
  orderedList: {
    md: listOf((_item, i, list) => `${startOf(list) + i}. `),
    html: wrap('ol', (n) => (startOf(n) === 1 ? '' : ` start="${startOf(n)}"`)),
  },
  taskList: { md: listOf((item) => `- [${item.attrs?.checked ? 'x' : ' '}] `), html: wrap('ul') },
  listItem: { md: (n, w) => w.itemBody(n), html: wrap('li') },
  taskItem: {
    md: (n, w) => w.itemBody(n),
    html: (n, w) => `<li>${n.attrs?.checked ? '☑' : '☐'} ${w.blocks(n.content, 'html')}</li>`,
  },
  blockquote: { md: (n, w) => quoted(w.blocks(n.content, 'md')), html: wrap('blockquote') },
  callout: {
    md: (n, w) => {
      const parts = w.parts(n.content, 'md');
      const body = parts.map((p, i) => gap(parts[i - 1], p) + p.text).join('');
      return quoted(`[!${kindOf(n)}]${body}`);
    },
    html: (n, w) => `<blockquote><p><b>${kindOf(n)}</b></p>${w.blocks(n.content, 'html')}</blockquote>`,
  },
  details: {
    md: (n, w) => `<details>\n${w.blocks(n.content, 'md')}\n\n</details>`,
    html: wrap('details'),
  },
  // The reader of Markdown takes this line for HTML, whatever stands in it.
  detailsSummary: both((n, w) => `<summary>${w.inline(n.content, 'html')}</summary>`),
  detailsContent: both((n, w, how) => w.blocks(n.content, how)),
  codeBlock: {
    md: (n) => {
      const text = plainOf(n);
      const fence = '`'.repeat(Math.max(3, longest(text) + 1));
      return `${fence}${String(n.attrs?.language ?? '').replace(/[^\w+#.-]/g, '')}\n${text}\n${fence}`;
    },
    // An empty line would end the HTML for a reader of Markdown.
    html: (n) => `<pre>${html(plainOf(n)).replace(/\r\n?|\n/g, '&#10;')}</pre>`,
  },
  table: {
    md: (n, w) => (isPlainTable(n) ? w.table(n) : w.write(n, 'html')),
    html: wrap('table'),
  },
  tableRow: { md: (n, w) => w.blocks(n.content, 'html'), html: wrap('tr') },
  tableHeader: cell('th'),
  tableCell: cell('td'),
  horizontalRule: both((_n, _w, how) => (how === 'md' ? '***' : '<hr>')),
  contents: both(writeContents),
  drawing: both((n, w, how) => {
    const place = w.drawing(n);
    return how === 'md' ? `![Drawing](${angled(place)})` : `<img src="${html(place)}" alt="Drawing">`;
  }),
  picture: both((n, w, how) => {
    const caption = String(n.attrs?.caption ?? '');
    const place = n.attrs?.id ? w.places.file(String(n.attrs.id)) : null;
    // One that was not got from the web yet, or whose file is gone. Nothing here may make a reader fetch it.
    if (place === null) {
      const from = addressOf(String(n.attrs?.src ?? ''));
      return from ? w.link(caption || 'picture on the web', from, how) : w.words(caption, how);
    }
    const marks = Array.isArray(n.attrs?.ink) && n.attrs.ink.length ? ' "with pen marks, which Aven shows"' : '';
    if (how === 'html') return `<img src="${html(placeOf(place))}" alt="${html(caption)}">`;
    return `![${markdown(caption).replace(/\s+/g, ' ')}](${angled(placeOf(place))}${marks})`;
  }),
  recording: chip('Recording'),
  video: chip('file', 'Video: '),
  attachment: chip('File'),
  noteLink: both((n, w, how) => {
    const name = String(n.attrs?.label ?? n.attrs?.title ?? '') || 'Untitled';
    const to = w.leadsTo(n);
    return to === null ? w.words(name, how) : w.link(name, to, how);
  }),
};

export const levelOf = (n: DocNode) => Math.min(3, Math.max(1, Number(n.attrs?.level) || 1));
const kindOf = (n: DocNode) => ['tip', 'warning', 'question'].find((k) => k === n.attrs?.kind) ?? 'note';
export const angled = (place: string) => (/[\s()\\]|[^\u0020-\u007e]/.test(place) ? `<${place}>` : place);
const plainOf = (n: DocNode): string => n.text ?? (n.content ?? []).map(plainOf).join('');
const longest = (text: string) => Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
const isList = (n: DocNode) => n.type.endsWith('List') || n.type === 'contents';
/** A list that may stand right under a line of words. Any other would be read as more words of it. */
const FOLLOWS = /^(-|1\.) \S/;
/** What stands between two blocks. Two lists in a row would be read as one. */
const gap = (before: Part | undefined, p: Part): string => {
  if (!before) return p.n.type === 'paragraph' ? '\n' : '\n\n';
  return isList(before.n) && isList(p.n) ? '\n\n<!-- -->\n\n' : '\n\n';
};

/** Two signs that touch would be read as one: "**a**" and "*b*", or "!" and a link after it. */
function joined(before: string, text: string, how: How): string {
  const last = before.at(-1);
  const touch = how === 'md' && (/^[*~=`]/.test(text) ? last === text[0] : last === '!' && text.startsWith('['));
  // "www.…" goes on until the next space, and would take the link behind it along.
  const address = how === 'md' && /^[[!]/.test(text) && /www\.[^\s<]*$/.test(before.slice(-2000));
  return before + (touch || address ? '<!-- -->' : '') + text;
}

/** The lines of a paragraph, each safe at its beginning. An empty one between them would end the paragraph. */
function lines(text: string): string {
  const all = text.trimEnd().split('\n');
  while (all.length && !all[0]!.trim()) all.shift();
  return all.map((line) => (line.trim() ? lineStart(line) : '<br>')).join('\n');
}
function indented(text: string, first: string, rest: string): string {
  return text
    .split('\n')
    .map((line, i) => (line ? (i ? rest : first) + line : (i ? rest : first).trimEnd()))
    .join('\n');
}
/** A table that Markdown can say: nothing merged, and only lines of words in it. */
function isPlainTable(n: DocNode): boolean {
  const rows = n.content ?? [];
  const width = rows[0]?.content?.length ?? 0;
  return (
    width > 0 &&
    rows.every(
      (row) =>
        row.content?.length === width &&
        row.content.every(
          (c) => !span(c, 'colspan') && !span(c, 'rowspan') && (c.content ?? []).every((b) => b.type === 'paragraph'),
        ),
    )
  );
}

/** Whether a note holds only kinds of blocks and marks that this Aven knows. */
export function onlyKnown(n: DocNode): boolean {
  if (typeof n !== 'object' || n === null || !Object.hasOwn(NODES, String(n.type))) return false;
  if (n.type === 'text' && typeof n.text !== 'string') return false;
  const marks = n.marks ?? [];
  if (!Array.isArray(marks) || !marks.every((m) => Object.hasOwn(MARKS, String(m?.type)))) return false;
  return n.content === undefined || (Array.isArray(n.content) && n.content.every(onlyKnown));
}

export class Writer {
  /** How each block and mark is written. The writer for AI apps (`shared/agent/markdown.ts`) takes others for some. */
  protected nodes: Partial<Record<string, NodeWriter>> = NODES;
  protected markWriters: Partial<Record<string, MarkWriter>> = MARKS;
  private drawn = 0;
  private readonly remarks = new Map<string, number>();
  private readonly signed = new Set<string>();

  /** The headings at the top of the note being written, for its contents lists. */
  headings: Heading[] = [];
  /** Between the brackets of a link, or in a cell of a table of Markdown. */
  inLink = false;
  private inCell = false;

  constructor(readonly places: MarkdownPlaces) {
    places.comments?.forEach((c, i) => this.remarks.set(c.id, i + 1));
  }

  write(n: DocNode, how: How): string {
    const own = this.nodes[n.type];
    // A kind from a later Aven: its words at least.
    if (!own) return n.text ? this.words(n.text, how) : this.blocks(n.content, how);
    return own[how](n, this);
  }

  /** Each block that has something to say. */
  parts(content: DocNode[] | undefined, how: How): Part[] {
    return (content ?? []).map((n) => ({ n, text: this.write(n, how) })).filter((p) => p.text);
  }
  blocks(content: DocNode[] | undefined, how: How): string {
    const parts = this.parts(content, how);
    return parts.map((p, i) => (i && how === 'md' ? gap(parts[i - 1]!, p) : '') + p.text).join('');
  }

  /** What stands in a point of a list. A list right under its first line stays close to it. */
  itemBody(item: DocNode): string {
    const parts = this.parts(item.content, 'md');
    // A box to tick with nothing beside it is no box, and some readers take "1. 7. x" for words.
    const [first] = parts;
    if (
      first ? isList(first.n) || (item.type === 'taskItem' && first.n.type !== 'paragraph') : item.type === 'taskItem'
    )
      parts.unshift({ n: { type: 'paragraph' }, text: '\u00a0' });
    return parts
      .map((p, i) => {
        const before = parts[i - 1];
        if (!before) return p.text;
        return (before.n.type === 'paragraph' && FOLLOWS.test(p.text) ? '\n' : gap(before, p)) + p.text;
      })
      .join('');
  }

  // ---- a line of words ---------------------------------------------------------------------------

  inline(content: DocNode[] | undefined, how: How): string {
    const runs = (content ?? []).map((node) => ({
      node,
      marks: [...(node.marks ?? [])].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type)),
    }));
    return this.runs(this.besideLinks(runs), how);
  }

  /** Whether it is written as a link of its own. */
  protected ownLink(n: DocNode): boolean {
    const id = String(n.attrs?.id ?? '');
    if (n.type === 'recording' || n.type === 'video' || n.type === 'attachment') return this.places.file(id) !== null;
    if (n.type === 'noteLink') return this.leadsTo(n) !== null;
    const notHere = n.type === 'picture' && (!n.attrs?.id || this.places.file(id) === null);
    return notHere && Boolean(addressOf(String(n.attrs?.src ?? '')));
  }

  /** A link cannot stand in a link: the outer one would break, and its address stand among the words. So what is a
      link of its own is written beside the link it was in. A link round nothing else keeps its address behind it. */
  private besideLinks(runs: Run[]): Run[] {
    const linkOf = (r: Run | undefined) => {
      const mark = r?.marks.find((m) => m.type === 'link');
      return mark && addressOf(String(mark.attrs?.href ?? '')) ? JSON.stringify(mark) : null;
    };
    const out: Run[] = [];
    for (let i = 0; i < runs.length;) {
      const link = linkOf(runs[i]);
      let end = i + 1;
      while (link && end < runs.length && linkOf(runs[end]) === link) end += 1;
      const group = runs.slice(i, end);
      i = end;
      if (!link || !group.some((r) => this.ownLink(r.node))) {
        out.push(...group);
        continue;
      }
      const without = (r: Run) => ({ node: r.node, marks: r.marks.filter((m) => m.type !== 'link') });
      out.push(...group.map((r) => (this.ownLink(r.node) ? without(r) : r)));
      if (!group.every((r) => this.ownLink(r.node))) continue;
      const plain = (text: string, marks: DocMark[] = []) => ({ node: { type: 'text', text }, marks });
      out.push(
        plain(' ('),
        plain(
          'link',
          group[0]!.marks.filter((m) => m.type === 'link'),
        ),
        plain(')'),
      );
    }
    return out;
  }

  private runs(runs: Run[], how: How): string {
    let out = '';
    for (let i = 0; i < runs.length;) {
      const { node, marks } = runs[i]!;
      const [mark] = marks;
      if (!mark) {
        out = joined(out, this.write(node, how), how);
        i += 1;
        continue;
      }
      const own = JSON.stringify(mark);
      const same = (m: DocMark) => m.type === mark.type && JSON.stringify(m) === own;
      let end = i + 1;
      while (end < runs.length && runs[end]!.marks.some(same)) end += 1;
      const group = runs.slice(i, end).map((r) => ({ node: r.node, marks: r.marks.filter((m) => !same(m)) }));
      const linked = this.inLink;
      this.inLink ||= mark.type === 'link';
      const inside = this.inside(group, mark, how);
      this.inLink = linked;
      out = this.marked(out, mark, inside, how, runs[end]?.node);
      i = end;
    }
    return out;
  }

  private inside(group: Run[], mark: DocMark, how: How): string {
    if (mark.type !== 'code' || how === 'html') return this.runs(group, how);
    // Between backticks nothing else is read as a sign.
    const text = group
      .map(({ node }) => (node.type === 'text' ? node.text : ' '))
      .join('')
      .replace(/\s+/g, ' ');
    if (!text.trim()) return text;
    // In a table a "|" between backticks is read in one way by some and in another by others.
    if (this.inCell && text.includes('|')) return `<code>${markdown(text, true)}</code>`;
    const fence = '`'.repeat(longest(text) + 1);
    const pad = /^[`]|[`]$/.test(text.trim()) ? ' ' : '';
    const [before, after] = [text.startsWith(' ') ? ' ' : '', text.endsWith(' ') ? ' ' : ''];
    return before + fence + pad + text.trim() + pad + fence + after;
  }

  /** A mark round words: the space at its ends stays outside, where it does no harm. */
  protected marked(before: string, mark: DocMark, inside: string, how: How, next?: DocNode): string {
    const words = inside.trim();
    if (!words) return before + inside;
    const at = inside.length - inside.trimStart().length;
    const [lead, tail] = [inside.slice(0, at), inside.slice(at + words.length)];
    const write = this.markWriters[mark.type];
    if (!write) return before + inside;
    const after = next ? (next.type === 'hardBreak' ? ' ' : (next.text ?? 'x')) : '';
    const beside = { before: (before + lead).slice(-1), after: (tail + after).slice(0, 1) };
    return joined(before + lead, write(words, mark, how, this, beside), how) + tail;
  }

  /** Where a link to a note leads in the copy: its file, and the heading after "#". Null: nowhere. */
  leadsTo(n: DocNode): string | null {
    const id = String(n.attrs?.id ?? '');
    const file = this.places.note(id);
    const words = n.attrs?.anchor ? this.places.heading?.(id, String(n.attrs.anchor)) : null;
    const after = words ? `#${words}` : '';
    if (file !== null) return placeOf(file) + after;
    return after && id === this.places.own ? after : null;
  }

  words(text: string, how: How): string {
    return this.write({ type: 'text', text }, how);
  }
  link(name: string, address: string, how: How): string {
    const line = name.replace(/\s+/g, ' ');
    const words = how === 'md' ? markdown(line, true) : html(line);
    return how === 'md' ? `[${words}](${angled(address)})` : `<a href="${html(address)}">${words}</a>`;
  }
  /** A name that leads to a place in the copy, or only the name where there is none. */
  anchor(name: string, place: string | null, how: How): string {
    return place === null ? this.words(name, how) : this.link(name, placeOf(place), how);
  }

  drawing(n: DocNode): string {
    this.drawn += 1;
    const svg = drawingSvg(n.attrs);
    return this.places.drawing
      ? placeOf(this.places.drawing(svg, this.drawn))
      : `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  // ---- tables ------------------------------------------------------------------------------------

  /** The words of one cell in one line. */
  cellWords(c: DocNode): string {
    this.inCell = true;
    const words = (c.content ?? [])
      .map((p) => this.inline(p.content, 'md').trim())
      .filter(Boolean)
      .join('<br>')
      .replace(/ *\n/g, '<br>')
      .replace(/\|/g, '\\|');
    this.inCell = false;
    return words;
  }
  table(n: DocNode): string {
    const rows = (n.content ?? []).map((row) => row.content ?? []);
    const width = rows[0]!.length;
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`;
    const head = rows[0]!.every((c) => c.type === 'tableHeader') ? rows.shift()! : null;
    const side = (c: DocNode | undefined) => ({ center: ':---:', right: '---:' })[String(c?.attrs?.align)] ?? '---';
    return [
      line(head ? head.map((c) => this.cellWords(c)) : Array.from({ length: width }, () => ' ')),
      line(Array.from({ length: width }, (_, i) => side((head ?? rows[0])?.[i]))),
      ...rows.map((cells) => line(cells.map((c) => this.cellWords(c)))),
    ].join('\n');
  }

  // ---- comments ----------------------------------------------------------------------------------

  /** The number of a comment, once, behind the first words that carry it. */
  remarkSign(id: string): string {
    const n = this.remarks.get(id);
    if (n === undefined || this.signed.has(id)) return '';
    this.signed.add(id);
    return `<sup>[${n}]</sup>`;
  }
  comments(): string {
    const all = (this.places.comments ?? []).map((c, i) => {
      const quote = c.quote.trim() ? `“${markdown(c.quote.replace(/\s+/g, ' ').trim())}”: ` : '';
      const words = quote + this.words(c.text.trim(), 'md') + (c.doneAt === null ? '' : ' (done)');
      return indented(lines(words), `${i + 1}. `, ' '.repeat(String(i + 1).length + 2));
    });
    return all.length ? `---\n\n## Comments\n\n${all.join('\n')}` : '';
  }
}

const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
function headOf(head: Head): string {
  const one = (text: string) => markdown(text.replace(/\s+/g, ' ').trim());
  return [
    `# ${one(head.title).replace(/(^|\s)(#+)$/, '$1\\$2')}`,
    '',
    [
      `Notebook: ${one(head.notebook)}`,
      ...(head.tags.length ? [`Tags: ${head.tags.map(one).join(', ')}`] : []),
      `Written: ${DAY.format(head.createdAt)}`,
      `Changed: ${DAY.format(head.updatedAt)}`,
    ].join('  \n'),
    '',
    '---',
  ].join('\n');
}

/** The writers as they stand, for one that writes some kinds otherwise. */
export const written = { nodes: NODES, marks: MARKS };

export function writeMarkdown(doc: NoteDoc, places: MarkdownPlaces): string {
  const w = new Writer(places);
  const body = w.write(doc, 'md');
  return `${[places.head ? headOf(places.head) : '', body, w.comments()].filter(Boolean).join('\n\n')}\n`;
}
