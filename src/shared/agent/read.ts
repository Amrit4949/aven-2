/* What an AI app sends as Markdown, as blocks: the reader of files that are brought in (`shared/legacy/markdown.ts`),
   with the small tags of `write.ts` turned back. It is treated like a paste from outside: nothing in it can run, a
   picture from the web is only a chip until the person presses "Get it", and nothing is pulled out of the library that
   the note does not hold already. What cannot be taken is refused with words the app can act on; nothing is cut. */

import type { DocMark, DocNode } from '../doc/types';
import { closing } from '../import/markdown';
import { readInline } from '../legacy/inline';
import { readBody, type BodyContext } from '../legacy/markdown';
import { attrOf, unescape, written, type OpenTag, type OwnTag, type TagOps } from '../legacy/tags';

/** The app's Markdown cannot be taken; the words say what to do instead. */
export class Unreadable extends Error {}

export interface Refs {
  /** Ids of the pictures, files and recordings it may name. */
  files: Set<string>;
  /** Ids of the comments whose words it may mark. */
  comments: Set<string>;
  /** The title of a note of the library, or null. */
  noteTitle: (id: string) => string | null;
  /** The note a "[[title]]" means, or null. */
  noteByTitle?: (title: string) => string | null;
}

const COLOURS = ['red', 'blue', 'green', 'purple', 'orange', 'grey'];
const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink', 'orange'];
const PENS = ['red', 'blue', 'green', 'yellow', 'ink'];

const said = (attrs: string, name: string): string => written(attrOf(attrs, name));
const has = (attrs: string, name: string): boolean => new RegExp(`\\s${name}(\\s*=|\\s|$|/)`, 'i').test(attrs);

function oneOf(value: string, all: string[], what: string): string {
  if (all.includes(value)) return value;
  throw new Unreadable(`${what} can be ${all.join(', ')}; not "${value.slice(0, 30)}".`);
}

/** The words between a tag and its closing tag, and where that ends. */
function inside(s: string, from: number, name: string): { words: string; end: number } {
  const at = s.indexOf(`</${name}>`, from);
  if (at < 0) throw new Unreadable(`A <${name}> is not closed.`);
  return { words: written(unescape(s.slice(from, at))), end: at + name.length + 3 };
}

function start(tags: OpenTag[], ops: TagOps, name: string, mark: DocMark, source: string): void {
  const key = `<${name}${tags.length}`;
  ops.start(key, mark, source);
  tags.push({ name, key });
}

function ownTags(refs: Refs): OwnTag {
  return (s, tag, tags, ops) => {
    const { name, attrs, closing: closes, end, all } = tag;
    if (closes) return null;
    if (name === 'span') {
      if (has(attrs, 'data-comment')) {
        start(tags, ops, name, { type: 'comment', attrs: { id: said(attrs, 'data-comment') } }, all);
        return end;
      }
      if (has(attrs, 'data-ring')) {
        const color = oneOf(said(attrs, 'data-ring'), PENS, 'A ring');
        start(tags, ops, name, { type: 'ring', attrs: { color } }, all);
        return end;
      }
      if (has(attrs, 'data-size')) {
        const size = Number(said(attrs, 'data-size'));
        if (!Number.isInteger(size) || size < 8 || size > 72) throw new Unreadable('A size can be 8 to 72.');
        const colour = /color\s*:\s*([a-z]+)/i.exec(said(attrs, 'style'))?.[1];
        const color = colour ? oneOf(colour.toLowerCase(), COLOURS, 'A letter colour') : null;
        start(tags, ops, name, { type: 'textStyle', attrs: { size, color } }, all);
        return end;
      }
      if (has(attrs, 'data-video'))
        throw new Unreadable('A video cannot be added or written here. Change the words beside it in place.');
      for (const [data, type] of [
        ['data-file', 'attachment'],
        ['data-recording', 'recording'],
      ] as const)
        // prettier-ignore
        if (has(attrs, data)) {
          const chip = inside(s, end, name);
          ops.node({ type, attrs: { id: said(attrs, data), name: chip.words } });
          return chip.end;
        }
      return null;
    }
    if (name === 'mark' && has(attrs, 'data-color')) {
      const color = oneOf(said(attrs, 'data-color'), HIGHLIGHTS, 'A highlight');
      start(tags, ops, name, { type: 'highlight', attrs: { color } }, all);
      return end;
    }
    if (name === 'u' && has(attrs, 'data-color')) {
      const color = oneOf(said(attrs, 'data-color'), PENS, 'A line');
      start(tags, ops, name, { type: 'underline', attrs: { color } }, all);
      return end;
    }
    if (name === 'a' && has(attrs, 'data-note')) {
      const link = inside(s, end, name);
      const id = said(attrs, 'data-note') || null;
      if (id !== null && refs.noteTitle(id) === null) throw new Unreadable('A link names a note that is not there.');
      const label = has(attrs, 'data-label') ? said(attrs, 'data-label') : null;
      const title = has(attrs, 'data-title') ? said(attrs, 'data-title') : link.words;
      const anchor = said(attrs, 'data-anchor') || null;
      ops.node({ type: 'noteLink', attrs: { id, title, anchor, label } });
      return link.end;
    }
    if (name === 'img' && has(attrs, 'data-picture')) {
      const number = (key: string) => (has(attrs, key) ? Number(said(attrs, key)) || null : null);
      ops.node({
        type: 'picture',
        attrs: {
          id: said(attrs, 'data-picture') || null,
          src: said(attrs, 'data-src') || null,
          width: number('data-width'),
          px: number('data-px'),
          caption: said(attrs, 'alt'),
        },
      });
      return end;
    }
    return null;
  };
}

const BLOCKISH = /^\s{0,3}<(!--|details|summary|table|thead|tbody|tr|td|th|p|div|ul|ol|li|dl|blockquote|pre|h[1-6]|figure|section|article|center|hr|video|audio|svg|math|input|button|form)(?=[\s/>]|$)/i; // prettier-ignore
/** What a paste from outside never keeps. Written as words, inside code, they are fine. */
const NEVER = /<\s*\/?\s*(script|style|iframe|object|embed)(?=[\s/>]|$)/i;

function blockReader(ctx: BodyContext): NonNullable<BodyContext['block']> {
  return {
    starts: (line) => BLOCKISH.test(line),
    read(lines, i, inner) {
      const name = BLOCKISH.exec(lines[i]!)![1]!.toLowerCase();
      if (name === '!--') {
        for (let k = i; k < lines.length; k += 1) {
          const at = lines[k]!.indexOf('-->');
          if (at >= 0) return lines[k]!.slice(at + 3).trim() ? null : { nodes: [], end: k + 1 };
        }
        return null;
      }
      const end = name === 'details' ? closing(lines, i, 'details') : -1;
      if (end < 0)
        throw new Unreadable(`Write Markdown, not an HTML <${name}>. Words meant as code go into a code block.`);
      const last = lines[end]!;
      const cut = last.toLowerCase().lastIndexOf('</details>');
      if (last.slice(cut + '</details>'.length).trim()) throw new Unreadable('Put </details> on a line of its own.');
      let body = [...lines.slice(i, end), last.slice(0, cut)]
        .join('\n')
        .replace(/^\s*<details(\s[^>]*)?>[ \t]*\n?/i, '');
      const summary = /^\s*<summary>([\s\S]*?)<\/summary>[ \t]*\n?/i.exec(body);
      if (summary) body = body.slice(summary[0].length);
      const words = summary ? readInline(summary[1]!.trim(), ctx) : [];
      if (words.some((w) => w.type !== 'text'))
        throw new Unreadable('The line seen of a hidden answer holds words only.');
      const rest = inner(body.split('\n'));
      const node: DocNode = {
        type: 'details',
        content: [
          { type: 'detailsSummary', ...(words.length ? { content: words } : {}) },
          { type: 'detailsContent', content: rest.length ? rest : [{ type: 'paragraph' }] },
        ],
      };
      return { nodes: [node], end: end + 1 };
    },
  };
}

/** The signs that no note holds: control characters, and halves of a letter. */
export const cleanText = (text: string): string =>
  text
    .toWellFormed()
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');

const outsideCode = (md: string): string =>
  md.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n {0,3}\1[`~]*[ \t]*$/gm, '').replace(/(`+)[^`\n]*?\1/g, '');

/** Each place of the blocks that names a file or a comment, held against what may be named. */
function held(node: DocNode, refs: Refs): void {
  const id = node.attrs?.id;
  if (['picture', 'recording', 'video', 'attachment'].includes(node.type) && id && !refs.files.has(String(id)))
    throw new Unreadable('That picture or file is not in this note. To add a picture, use add_picture.');
  for (const m of node.marks ?? [])
    if (m.type === 'comment' && !refs.comments.has(String(m.attrs?.id)))
      throw new Unreadable('There is no such comment on these words. To add one, use add_comment.');
  node.content?.forEach((n) => held(n, refs));
}

export function readAppMarkdown(source: string, refs: Refs): DocNode[] {
  const md = cleanText(source);
  const never = NEVER.exec(outsideCode(md));
  if (never) throw new Unreadable(`Notes hold no <${never[1]!.toLowerCase()}>. To write it as words, put it in code.`);
  const ctx: BodyContext = {
    html: true,
    tag: ownTags(refs),
    resolveNote: refs.noteByTitle,
    local: (target, label, image) => {
      if (/^data:/i.test(target)) throw new Unreadable('Send a picture with add_picture, not inside the words.');
      const id = /^aven-picture:(.+)$/i.exec(target)?.[1];
      return image && id ? { type: 'picture', attrs: { id, caption: label } } : null;
    },
  };
  ctx.block = blockReader(ctx);
  const blocks = readBody(md, ctx).content as DocNode[];
  blocks.forEach((b) => held(b, refs));
  return blocks;
}
