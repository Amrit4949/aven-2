/* A page of HTML as a note's blocks, by the cleaning of a paste (`convert`). What the page names beside its file is
   put into `refs`, for the main process to look for: nothing here opens a file or asks an address. Also the content
   of a note of an exported-notes file, which is HTML-like. */

import type { DocNode } from '../doc/types';
import { convert } from '../paste/html';
import { find, isEl, textOf, type El, type Html } from '../paste/tree';
import { isSafeUrl } from '../legacy/tags';
import type { Ref } from './types';

/** HTML as the browser reads it, which runs no script and loads nothing. */
export type Parse = (html: string) => El;

const MARK = 'data:image/x-aven-ref;base64,';
const MEDIA = 'data:image/x-aven-media;base64,';
const WEB = /^https?:\/\//i;

/** Every picture and link that leads to something beside the file becomes a ref. A "#" link and an address of the web
    stay as they are. */
export function localRefs(el: El, refs: Ref[]): El {
  const add = (target: string, label: string, image: boolean): El => {
    refs.push({ target, label, image });
    return { tag: 'img', attrs: { src: `${MARK}${refs.length - 1}` }, kids: [] };
  };
  const visit = (n: Html): Html => {
    if (!isEl(n)) return n;
    if (n.tag === 'img') {
      const src = (n.attrs.src ?? '').trim();
      return src && !WEB.test(src) && !src.startsWith(MEDIA) ? add(src, (n.attrs.alt ?? '').trim(), true) : n;
    }
    if (n.tag === 'a') {
      let href = (n.attrs.href ?? '').trim();
      // Written without "https://", as a person types it: an address of the web, and no file beside this one.
      if (/^www\.[^\s/]+\.[^\s]+$/i.test(href)) href = `https://${href}`;
      // A link round a picture is left to the picture.
      if (href && !href.startsWith('#') && !isSafeUrl(href) && !/^[a-z][a-z0-9+.-]+:/i.test(href))
        if (!find(n, (x) => x.tag === 'img')) return add(href, textOf(n).trim(), false);
      if (href !== n.attrs.href) return { ...n, attrs: { ...n.attrs, href }, kids: n.kids.map(visit) };
    }
    return { ...n, kids: n.kids.map(visit) };
  };
  return visit(el) as El;
}

/** The marks of `localRefs` and of media written the way a note keeps them until the main process has looked. */
function named(blocks: DocNode[]): DocNode[] {
  return blocks.map((n) => {
    const src = n.type === 'picture' ? String(n.attrs?.src ?? '') : '';
    if (src.startsWith(MARK)) return { ...n, attrs: { ...n.attrs, src: `aven-ref:${src.slice(MARK.length)}` } };
    if (src.startsWith(MEDIA)) return { ...n, attrs: { ...n.attrs, src: `aven-media:${src.slice(MEDIA.length)}` } };
    return n.content ? { ...n, content: named(n.content) } : n;
  });
}

export function htmlBlocks(body: El, refs: Ref[]): { blocks: DocNode[]; lost: number } {
  const { blocks, lost } = convert(localRefs(body, refs));
  return { blocks: named(blocks), lost };
}

// ---- the content of an exported note ------------------------------------------------------------

const TAG_ATTRS = `(?:\\s+[^\\s=>/"']+(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?)*\\s*`;
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'area', 'source', 'wbr']);
const attr = (attrs: string, name: string): string =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs)?.slice(1).find((v) => v !== undefined) ?? ''; // prettier-ignore

/** The content as HTML that the browser reads as it was meant: a tag that closes itself is closed, a picture or file
    of the note ("en-media", named by the MD5 of its bytes) stands where it stood, a to-do ("en-todo") is a box. */
function asHtml(content: string, counts: { locked: number }): string {
  return content
    .replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/gi, '')
    .replace(new RegExp(`<en-crypt(${TAG_ATTRS})>[\\s\\S]*?(</en-crypt>|$)`, 'gi'), () => {
      counts.locked += 1;
      return ' [A locked part, which cannot be read here] ';
    })
    .replace(new RegExp(`<en-media(${TAG_ATTRS})/?>(?:\\s*</en-media>)?`, 'gi'), (_all, attrs: string) => {
      const hash = attr(attrs, 'hash').toLowerCase();
      return `<img src="${MEDIA}${/^[0-9a-f]{32}$/.test(hash) ? hash : '0'.repeat(32)}">`;
    })
    .replace(new RegExp(`<en-todo(${TAG_ATTRS})/?>(?:\\s*</en-todo>)?`, 'gi'), (_all, attrs: string) =>
      attr(attrs, 'checked').toLowerCase() === 'true' ? '<input type="checkbox" checked>' : '<input type="checkbox">',
    )
    .replace(new RegExp(`<([A-Za-z][\\w:-]*)(${TAG_ATTRS})/>`, 'g'), (all, name: string, attrs: string) =>
      VOID.has(name.toLowerCase()) ? all : `<${name}${attrs}></${name}>`,
    );
}

const BOX = (n: Html): boolean => isEl(n) && n.tag === 'input' && (n.attrs.type ?? '') === 'checkbox';
const blank = (n: Html): boolean => !isEl(n) && !n.trim();
const SIGN = (n: Html): Html => (BOX(n) ? (isEl(n) && n.attrs.checked !== undefined ? '☑ ' : '☐ ') : n);
const LOOKS = new Set(['span', 'font', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'sub', 'sup', 'a', 'code']);
/** A box inside "<span>" or "<b>" stands at the head of its line all the same: it comes out before them. */
function outside(n: Html): Html[] {
  if (!isEl(n) || !LOOKS.has(n.tag) || find(n, (x) => x.tag === 'br')) return [n];
  const kids = n.kids.flatMap(outside);
  const at = kids.findIndex((k) => !blank(k));
  return at >= 0 && BOX(kids[at]!) ? [kids[at]!, { ...n, kids: kids.slice(at + 1) }] : [{ ...n, kids }];
}
const LINES = new Set(['div', 'p', 'td', 'th', 'en-note', 'body', 'li', 'blockquote', 'span', 'font', 'center']);
const item = (kids: Html[]): El => {
  const box = kids.find(BOX) as El;
  return {
    tag: 'li',
    attrs: { 'data-type': 'taskItem', 'data-checked': String(box.attrs.checked !== undefined) },
    kids: kids.filter((k) => k !== box),
  };
};

/** A line that begins with a box is a point of a to-do list: lines are what stands between breaks, or a block of its
    own. A box in the middle of a line stays a sign: ☐ or ☑. */
export function todos(el: El): El {
  const kids = el.kids.flatMap(outside).map((k) => (isEl(k) ? todos(k) : k));
  const startsWithBox = (list: Html[]) => BOX(list.find((k) => !blank(k)) ?? '');
  // The lines of this element, split at its breaks.
  if (LINES.has(el.tag) && kids.some(BOX) && kids.some((k) => isEl(k) && k.tag === 'br')) {
    const lines: Html[][] = [[]];
    for (const k of kids) {
      if (isEl(k) && k.tag === 'br') lines.push([]);
      else lines[lines.length - 1]!.push(k);
    }
    const split: Html[] = lines.map((l) =>
      startsWithBox(l) ? { tag: 'ul', attrs: {}, kids: [item(l)] } : { tag: 'div', attrs: {}, kids: l.map(SIGN) },
    );
    return { ...el, kids: merged(split) };
  }
  const out: Html[] = [];
  for (const k of kids) {
    if (isEl(k) && (k.tag === 'div' || k.tag === 'p') && startsWithBox(k.kids))
      out.push({ tag: 'ul', attrs: {}, kids: [item(k.kids)] });
    else out.push(k);
  }
  if (LINES.has(el.tag) && startsWithBox(out)) return { ...el, kids: [{ tag: 'ul', attrs: {}, kids: [item(out)] }] };
  return {
    ...el,
    kids: merged(out).map(SIGN),
  };
}

/** Lists that follow one another are one list. */
function merged(kids: Html[]): Html[] {
  const out: Html[] = [];
  for (const k of kids) {
    const last = out[out.length - 1];
    if (isEl(k) && k.tag === 'ul' && last && isEl(last) && last.tag === 'ul')
      out[out.length - 1] = { ...last, kids: [...last.kids, ...k.kids] };
    else if (!(blank(k) && last && isEl(last) && last.tag === 'ul')) out.push(k);
  }
  return out;
}

export function enmlBlocks(
  content: string,
  parse: Parse,
  refs: Ref[],
): { blocks: DocNode[]; lost: number; locked: number } {
  const counts = { locked: 0 };
  const tree = todos(parse(asHtml(content, counts)));
  return { ...htmlBlocks(tree, refs), locked: counts.locked };
}
