/* What Aven puts on the clipboard. The HTML keeps everything a note has, for pasting back into Aven, and
   carries the looks as plain styles too, for Word, Docs and mail: highlights, colours, sizes, table borders,
   answers open, and pictures inside it when there are at most ten. As plain text, bullets are "-" and the
   cells of a table are set apart by tabs.

   The colours are those of the White theme whichever is on (tokens.css, --out-*): the paper pasted into is white. */

import { Extension } from '@tiptap/core';
import { DOMSerializer, type Fragment, type Node as PMNode, type Schema, type Slice } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { contentsLines, topHeadings } from '../../shared/doc/contents';
import type { Heading } from '../../shared/doc/headings';
import type { DocNode } from '../../shared/doc/types';
import { boxPng, type BoxLook } from './drawingPicture';

const MOST_PICTURES = 10;

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A style added for others. Aven's own paste takes it off again, from `data-was`. */
function style(el: Element, css: string) {
  const was = el.getAttribute('style');
  if (!el.hasAttribute('data-was')) el.setAttribute('data-was', was ?? '');
  el.setAttribute('style', was ? `${was};${css}` : css);
}

/** The picture as it is drawn on this screen, inside the HTML itself. Null if it has not come yet. */
function dataOf(img: HTMLImageElement): string | null {
  if (!img.complete || !img.naturalWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.drawImage(img, 0, 0);
  try {
    // A photograph stays a JPEG, which is far smaller.
    const photo = !/\.png|^data:image\/png/.test(img.src) && canvas.width * canvas.height > 400_000;
    return canvas.toDataURL(photo ? 'image/jpeg' : 'image/png', 0.92);
  } catch {
    return null;
  }
}

/** A contents list for another program: its lines as they are on the screen, on its ground. */
function dressContents(el: Element, headings: Heading[]) {
  const numbered = (el.getAttribute('data-look') ?? 'numbers') === 'numbers';
  const fill = el.getAttribute('data-fill');
  if (fill) style(el, `background-color:${token(`--out-fill-${fill}`)};padding:4px 12px`);
  for (const line of contentsLines(headings, Number(el.getAttribute('data-depth') ?? 3))) {
    const row = document.createElement('div');
    row.style.marginLeft = `${line.depth * 24}px`;
    row.textContent = `${numbered ? line.number : '•'} ${line.words}`;
    el.appendChild(row);
  }
}

function dress(root: DocumentFragment | Element, pictures: Map<string, HTMLImageElement>, headings: () => Heading[]) {
  const all = <T extends Element>(css: string) => [...root.querySelectorAll<T>(css)];
  // Bold goes out as <b> with a weight: the plainest way to say it, and the one every program reads.
  for (const el of all('strong')) {
    const b = document.createElement('b');
    for (const a of el.attributes) b.setAttribute(a.name, a.value);
    b.append(...el.childNodes);
    el.replaceWith(b);
    style(b, 'font-weight:700');
  }
  // A highlight is a ground on the words themselves too, for a program that passes over <mark>.
  for (const el of all('mark')) {
    const ground = `background-color:${token(`--out-hl-${el.getAttribute('data-hl') ?? 'yellow'}`)}`;
    style(el, ground);
    const words = document.createElement('span');
    words.setAttribute('data-for-others', '');
    words.setAttribute('style', ground);
    words.append(...el.childNodes);
    el.append(words);
  }
  for (const el of all('u[data-line]'))
    style(el, `text-decoration-color:${token(`--out-pen-${el.getAttribute('data-line')}`)}`);
  for (const el of all('[data-ink]')) style(el, `color:${token(`--out-ink-${el.getAttribute('data-ink')}`)}`);
  for (const el of all('[data-size]')) style(el, `font-size:${Number(el.getAttribute('data-size'))}px`);
  for (const el of all('[data-ring]'))
    style(el, `border:1px solid ${token(`--out-pen-${el.getAttribute('data-ring')}`)};border-radius:8px`);
  for (const el of all('table')) {
    el.setAttribute('border', '1');
    el.setAttribute('cellspacing', '0');
    style(el, 'border-collapse:collapse');
  }
  for (const el of all('td, th')) {
    const fill = el.getAttribute('data-fill');
    style(
      el,
      `border:1px solid ${token('--out-border')};padding:4px 8px;vertical-align:top${fill ? `;background-color:${token(`--out-fill-${fill}`)}` : ''}`,
    );
  }
  for (const el of all('details')) el.setAttribute('open', '');
  for (const el of all('aside[data-callout]'))
    style(
      el,
      `border-left:4px solid ${token('--out-border')};padding:4px 12px;background-color:${token('--out-fill-grey')}`,
    );
  for (const el of all('blockquote')) style(el, `border-left:3px solid ${token('--out-border')};padding-left:12px`);
  for (const el of all('pre')) style(el, 'font-family:Consolas,monospace');
  for (const el of all('span[data-chip="attachment"], span[data-chip="recording"]'))
    el.textContent = el.getAttribute('data-name') ?? '';
  for (const el of all('span[data-chip="video"]')) el.textContent = `Video: ${el.getAttribute('data-name') ?? ''}`;
  for (const el of all('nav[data-contents]')) dressContents(el, headings());
  for (const el of all('div[data-drawing]')) {
    // Other programs get the box as a picture; Aven reads its strokes again.
    const img = document.createElement('img');
    img.src = boxPng({
      height: Number(el.getAttribute('data-height')),
      paper: el.getAttribute('data-paper') as BoxLook['paper'],
      ink: JSON.parse(el.getAttribute('data-ink-marks') ?? '[]') as BoxLook['ink'],
    });
    img.width = 600;
    img.alt = 'Drawing';
    el.appendChild(img);
  }
  const copied = all('span[data-picture]');
  for (const el of copied) {
    const id = el.getAttribute('data-id');
    const src = el.getAttribute('data-src');
    const found = id ? pictures.get(id) : undefined;
    const data = found && copied.length <= MOST_PICTURES ? dataOf(found) : null;
    if (data) {
      const img = document.createElement('img');
      img.src = data;
      const width = Number(el.getAttribute('data-width'));
      // As wide as on the page, in px: a share of a page means nothing elsewhere.
      img.width = width ? Math.round(6 * width) : Math.min(found!.naturalWidth, 600);
      img.alt = el.getAttribute('data-caption') ?? '';
      el.appendChild(img);
    } else if (!id && src) {
      // A picture that is a link stands in an <a> already. A link inside a link is taken apart by whoever
      // reads the HTML, and these words would then be read back as words of the note.
      if (el.closest('a')) el.append('Picture');
      else {
        const link = document.createElement('a');
        link.href = src;
        link.textContent = 'Picture';
        el.appendChild(link);
      }
    }
    const caption = el.getAttribute('data-caption');
    if (caption) el.append(document.createElement('br'), document.createTextNode(caption));
  }
}

/** The pictures of the note on the screen, by their id. */
const shown = (dom: Element): Map<string, HTMLImageElement> =>
  new Map(
    [...dom.querySelectorAll<HTMLElement>('.pic[data-id]')].flatMap((el) => {
      const img = el.querySelector('img');
      return img ? [[el.dataset.id!, img] as const] : [];
    }),
  );

export function copySerializer(schema: Schema, editorDom: () => Element, headings: () => Heading[]): DOMSerializer {
  const base = DOMSerializer.fromSchema(schema);
  const serializer = Object.create(base) as DOMSerializer;
  serializer.serializeFragment = (fragment: Fragment, options, target) => {
    const out = base.serializeFragment(fragment, options, target) as DocumentFragment;
    // Marked, so that it is known again as Aven's own. Words with no element get one to carry the mark.
    if (!target) {
      const doc = options?.document ?? document;
      if (![...out.childNodes].some((n) => n.nodeType === 1)) {
        const span = doc.createElement('span');
        span.append(...out.childNodes);
        out.appendChild(span);
      }
      for (const child of out.children) child.setAttribute('data-aven', '1');
      dress(out, shown(editorDom()), headings);
    }
    return out;
  };
  return serializer;
}

/** Windows gives what the main process copied back as a whole page, with ends of lines round it. The editor would read
    each as a line break of the note. */
function unframe(body: HTMLElement) {
  for (const side of ['firstChild', 'lastChild'] as const) {
    let node = body[side];
    const empty = (n: ChildNode) =>
      n.nodeType === 8 || (n.nodeType === 3 && !n.nodeValue!.trim() && /[\r\n]/.test(n.nodeValue!));
    while (node && empty(node)) {
      node.remove();
      node = body[side];
    }
  }
}

/** Before Aven's own HTML is read back, the styles that were added for others go. */
export function undress(html: string): string {
  if (!html.includes('data-aven=')) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  unframe(doc.body);
  for (const el of doc.body.querySelectorAll('[data-for-others]')) el.replaceWith(...el.childNodes);
  for (const el of doc.body.querySelectorAll('[data-was]')) {
    const was = el.getAttribute('data-was') ?? '';
    if (was) el.setAttribute('style', was);
    else el.removeAttribute('style');
    el.removeAttribute('data-was');
  }
  // Pictures inside are only for others: the note knows its picture by its id.
  for (const el of doc.body.querySelectorAll('span[data-picture], div[data-drawing], nav[data-contents]'))
    el.replaceChildren();
  return doc.body.innerHTML;
}

/** The words as plain text, as they would be typed. */
export function plainText(slice: Slice): string {
  const lines: string[] = [];
  const inline = (content: Fragment): string => {
    let out = '';
    content.forEach((c) => {
      if (c.isText) out += c.text;
      else if (c.type.name === 'hardBreak') out += '\n';
      else if (c.type.name === 'picture') out += String(c.attrs.caption ?? '');
      else if (c.type.name === 'noteLink') out += String(c.attrs.label ?? c.attrs.title ?? '');
      else if (c.type.name === 'attachment' || c.type.name === 'recording') out += String(c.attrs.name ?? '');
      else if (c.type.name === 'video') out += `Video: ${String(c.attrs.name ?? '')}`;
      else out += inline(c.content);
    });
    return out;
  };
  const walk = (node: PMNode, lead: string, indent: string) => {
    if (node.isTextblock) {
      const [first = '', ...rest] = inline(node.content).split('\n');
      lines.push(lead + first, ...rest.map((l) => indent + l));
      return;
    }
    const name = node.type.name;
    if (name === 'bulletList' || name === 'orderedList' || name === 'taskList') {
      let number = Number(node.attrs.start ?? 1);
      node.forEach((item) => {
        const sign =
          name === 'bulletList'
            ? '- '
            : name === 'orderedList'
              ? `${number++}. `
              : item.attrs.checked
                ? '[x] '
                : '[ ] ';
        item.forEach((child, _, i) => walk(child, i ? `${indent}  ` : indent + sign, `${indent}  `));
      });
      return;
    }
    if (name === 'table') {
      node.forEach((row) => {
        const cells: string[] = [];
        row.forEach((cell) => cells.push(cell.textBetween(0, cell.content.size, ' ', ' ').replace(/\s+/g, ' ')));
        lines.push(indent + cells.join('\t'));
      });
      return;
    }
    node.forEach((child, _, i) => walk(child, i ? indent : lead, indent));
  };
  if (slice.content.firstChild?.isInline) return inline(slice.content);
  slice.content.forEach((node) => walk(node, '', ''));
  return lines.join('\n');
}

export const CopyOut = Extension.create({
  name: 'copyOut',
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        props: {
          clipboardSerializer: copySerializer(
            editor.schema,
            () => editor.view.dom,
            () => topHeadings(editor.getJSON() as DocNode),
          ),
          transformPastedHTML: undress,
        },
      }),
    ];
  },
});
