/* Notes as pages of paper. Each note is drawn by the note's own schema, read-only and without an editor: nothing
   on the page can be pressed, typed in or changed, and no words are ever put into the page as HTML. The hidden
   print page and the preview in the dialog both draw through here. */

import { getSchema } from '@tiptap/core';
import { DOMSerializer, Node as PMNode, type DOMOutputSpec, type Mark as PMMark, type Schema } from '@tiptap/pm/model';
import { noteSchema } from '../editor/schema';
import { percentsOf } from '../editor/plugins/fitTable';
import { inkColour } from '../editor/plugins/drawingView';
import { firstPicture } from '../editor/plugins/videoFacts';
import { timeName } from '../shared/text/timeName';
import { siteOf } from '../editor/plugins/pictureView';
import { answerTables } from '../editor/commands/answers';
import { contentsLines, topHeadings } from '../shared/doc/contents';
import { headingKey, linkSays, type Heading } from '../shared/doc/headings';
import type { DocNode } from '../shared/doc/types';
import { devanagariRuns } from '../shared/text/devanagari';
import { heightOf, paperPath, PAPERS, STEP, strokesOf, UNIT, WIDE } from '../shared/ink/box';
import { pathElements, pathsOf, type Stroke } from '../shared/ink/draw';
import { TALLEST_MM, type PrintHead, type PrintNote, type PrintOptions } from '../shared/print';

export interface PaperHelp {
  /** Where a picture of the library is shown from. */
  fileUrl: (id: string) => string;
}

const SVG = 'http://www.w3.org/2000/svg';
/** A picture that does not come in this time is left as it is. */
const PATIENCE = 20_000;
/** A link may lead to the web or to a mail address. Anything else is only its words. */
const OPENS = /^(https?:|mailto:)/i;

let schema: Schema | null = null;
const theSchema = () => (schema ??= getSchema(noteSchema()));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, name = '', words = ''): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (name) made.className = name;
  if (words) made.textContent = words;
  return made;
}

// ---- what stands in a note ------------------------------------------------------------------------

function inkOnPicture(ink: (Stroke & { color: string })[], height: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'pic-ink');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('viewBox', `0 0 1000 ${height}`);
  for (const stroke of ink)
    for (const path of pathElements([stroke], 22, 10)) {
      path.style.stroke = `var(--${stroke.tool === 'pen' ? 'pen' : 'hl'}-${/^[a-z]+$/.test(stroke.color) ? stroke.color : 'red'})`;
      if (stroke.tool !== 'pen') path.style.opacity = '.55';
      svg.append(path);
    }
  return svg;
}

function picture(node: PMNode, help: PaperHelp): HTMLElement {
  const { id, src, width, px, ink } = node.attrs as {
    id: string | null;
    src: string | null;
    width: number | null;
    px: number | null;
    ink: (Stroke & { color: string })[] | null;
  };
  const caption = String(node.attrs.caption ?? '');
  const dom = el('span', 'pic');
  if (!id) {
    // Still on the web: nothing is fetched for paper.
    dom.className = 'pic is-missing';
    dom.append(
      el('span', 'pic-says', src ? `A picture from ${siteOf(src)}, not kept here` : 'A picture that is not here'),
    );
  } else {
    dom.style.width = width ? `${width}%` : px ? `${px}px` : 'fit-content';
    const frame = el('span', 'pic-frame');
    const img = el('img');
    img.alt = caption || 'Picture';
    img.src = help.fileUrl(id);
    frame.append(img);
    if (ink?.length) {
      const draw = () => {
        const height = Math.max(1, Math.round((1000 * (img.naturalHeight || 1)) / (img.naturalWidth || 1)));
        frame.append(inkOnPicture(ink, height));
      };
      img.addEventListener('load', draw, { once: true });
    }
    dom.append(frame);
  }
  if (caption) dom.append(el('span', 'pic-words', caption));
  return dom;
}

function drawing(node: PMNode): HTMLElement {
  const paper = PAPERS.find((p) => p === node.attrs.paper) ?? 'blank';
  const height = heightOf(node.attrs.height);
  const dom = el('div', 'drawing');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'drawing-ink');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('viewBox', `0 0 ${WIDE} ${height}`);
  const lines = svg.appendChild(document.createElementNS(SVG, 'path'));
  lines.setAttribute('class', 'drawing-paper');
  lines.setAttribute('d', paperPath(paper, height));
  for (const stroke of strokesOf(node.attrs.ink))
    for (const path of pathElements([stroke], UNIT, STEP)) {
      path.style.stroke = inkColour(stroke);
      if (stroke.tool !== 'pen') path.style.opacity = '.55';
      svg.append(path);
    }
  dom.append(svg);
  return dom;
}

/** A contents list, as on screen with every line open. */
function contents(node: PMNode, headings: Heading[]): HTMLElement {
  const { look, depth, fill, ink } = node.attrs as { look: string; depth: number; fill: string; ink: string };
  const dom = el('nav', 'contents');
  dom.dataset.look = look;
  if (fill) dom.dataset.fill = fill;
  if (ink) dom.dataset.ink = ink;
  for (const line of contentsLines(headings, depth)) {
    const row = el('div', 'contents-line');
    row.style.setProperty('--depth', String(line.depth));
    const mark = look === 'numbers' ? line.number : look === 'bullets' ? '•' : '';
    row.append(el('span', 'contents-mark', mark), el('span', 'contents-go', line.words));
    dom.append(row);
  }
  return dom;
}

/** A video: its first picture, which `ready` draws from the file, with its name and length under it. */
function video(node: PMNode): HTMLElement {
  const { id, width } = node.attrs as { id: string | null; width: number | null };
  const dom = el('span', 'print-video');
  dom.dataset.video = String(id ?? '');
  if (width) dom.style.width = `${width}%`;
  dom.append(el('span', 'print-video-says', `Video: ${String(node.attrs.name ?? '') || 'Video'}`));
  return dom;
}

/** A recording or a file: paper cannot hold it, so it is named. */
const named = (kind: string) => (node: PMNode) => {
  const dom = el('span', 'print-chip');
  dom.append(el('b', '', `${kind}: `), String(node.attrs.name ?? '') || kind);
  return dom;
};

/** The strokes the pen tied to a word, as lines of their own: a mask, as on screen, is left out on paper. They hang
    on an anchor without words, so that the words stay where they are in the order of the page. */
function ink(mark: PMMark): { dom: HTMLElement; contentDOM: HTMLElement } {
  const dom = el('span');
  const anchor = el('span', 'ink-anchor');
  const words = el('span');
  dom.append(anchor, words);
  const strokes = (mark.attrs.strokes ?? []) as Stroke[];
  if (strokes.length) {
    const { paths, box } = pathsOf(strokes);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('fill', 'none');
    for (const k of ['x', 'y', 'w', 'h'] as const) svg.style.setProperty(`--${k}`, `${box[k].toFixed(3)}em`);
    for (const { d, width } of paths) {
      const path = svg.appendChild(document.createElementNS(SVG, 'path'));
      path.setAttribute('d', d);
      path.setAttribute('stroke-width', String(width));
    }
    anchor.dataset.tool = strokes[0]!.tool;
    anchor.dataset.penColor = /^[a-z]+$/.test(String(mark.attrs.color)) ? String(mark.attrs.color) : 'red';
    anchor.append(svg);
  }
  return { dom, contentDOM: words };
}

function table(node: PMNode): DOMOutputSpec {
  const share = node.attrs.width as number | null;
  const cols: DOMOutputSpec[] = percentsOf(node).map((p) => ['col', { style: `width: ${p.toFixed(3)}%` }]);
  const style = share && share < 99.5 ? `width: ${share.toFixed(2)}%` : 'width: 100%';
  return ['table', { style }, ['colgroup', ...cols], ['tbody', 0]];
}

function serializer(note: PrintNote, help: PaperHelp): DOMSerializer {
  const base = DOMSerializer.fromSchema(theSchema());
  return new DOMSerializer(
    {
      ...base.nodes,
      picture: (node) => picture(node, help),
      drawing,
      contents: (node) => contents(node, topHeadings(note.doc)),
      recording: named('Recording'),
      video,
      attachment: named('File'),
      noteLink: (node) => {
        const { id, anchor, label } = node.attrs as { id: string | null; anchor: string | null; label: string | null };
        const head = id && anchor ? note.headings[headingKey(id, anchor)] : undefined;
        const words = label ?? (linkSays(node.attrs, id ? note.links[id] : undefined, head) || 'Untitled');
        return ['span', { 'data-chip': 'noteLink' }, String(words)];
      },
      // The title of a note is the first level of the page's outline, its headings are under it.
      heading: (node) => {
        const level = Math.min(3, Math.max(1, Number(node.attrs.level) || 1));
        return [`h${level + 1}`, { class: `h${level}` }, 0];
      },
      table,
      details: () => ['div', { class: 'answer' }, 0],
      detailsSummary: () => ['div', { class: 'answer-line' }, 0],
      detailsContent: () => ['div', { class: 'answer-body' }, 0],
    },
    {
      ...base.marks,
      ink,
      link: (mark) => {
        const href = String(mark.attrs.href ?? '');
        return OPENS.test(href) ? ['a', { href }, 0] : ['span', 0];
      },
    },
  );
}

/** How many tables of one cell stand in these notes that look like answers: they are printed as tables. */
export function answerTablesIn(notes: PrintNote[]): number {
  return notes.reduce((n, note) => {
    try {
      return n + answerTables(PMNode.fromJSON(theSchema(), note.doc)).length;
    } catch {
      return n;
    }
  }, 0);
}

/** All words of a note that this Aven cannot draw, one line for each block. */
function wordsOnly(node: DocNode, out: string[]): void {
  const inline = node.content?.some((c) => c.type === 'text');
  if (inline) out.push(node.content!.map((c) => c.text ?? '').join(''));
  else node.content?.forEach((c) => wordsOnly(c, out));
}

function body(note: PrintNote, help: PaperHelp): HTMLElement {
  const dom = el('div', 'note');
  try {
    const doc = PMNode.fromJSON(theSchema(), note.doc);
    dom.append(serializer(note, help).serializeFragment(doc.content));
  } catch {
    // Something of a later Aven: its words at least.
    const lines: string[] = [];
    wordsOnly(note.doc, lines);
    dom.replaceChildren(...lines.map((line) => el('p', '', line)));
  }
  return dom;
}

/** Marks the Hindi of a spaced note, which keeps the usual spacing so that its letters stay joined (print.css). */
function keepHindi(dom: HTMLElement): void {
  const texts: Text[] = [];
  const walk = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  for (const text of texts) {
    // From the end, so that the places of the runs before stay as they are.
    for (const { from, to } of devanagariRuns(text.data).reverse()) {
      const span = el('span', 'hindi');
      const run = text.splitText(from);
      run.splitText(to - from);
      run.replaceWith(span);
      span.append(run);
    }
  }
}

/** The rows of header cells at the top of a table go into its head, which is set again on each page. */
function heads(dom: HTMLElement): void {
  for (const table of dom.querySelectorAll('table')) {
    const rows = [...table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr')];
    let n = 0;
    while (n < rows.length && [...rows[n]!.children].every((c) => c.tagName === 'TH')) n += 1;
    // No cell of the head may reach into the rows below it.
    while (n && rows.slice(0, n).some((r, i) => [...r.cells].some((c) => c.rowSpan > n - i))) n -= 1;
    if (!n || n === rows.length) continue;
    const head = el('thead');
    head.append(...rows.slice(0, n));
    table.insertBefore(head, table.querySelector(':scope > tbody'));
  }
}

const commentIds = (node: DocNode, out: Set<string>): Set<string> => {
  for (const mark of node.marks ?? []) if (mark.type === 'comment') out.add(String(mark.attrs?.id));
  node.content?.forEach((c) => commentIds(c, out));
  return out;
};

/** The comments whose words stand in these parts, each with a number at its last words; with `gone` also those
    whose words are not in the note any more. A comment on words that are left out is left out with them. */
function comments(note: PrintNote, parts: HTMLElement[], gone: boolean, from: number): HTMLElement | null {
  if (!note.comments.length) return null;
  const last = new Map<string, HTMLElement>();
  for (const part of parts)
    for (const span of part.querySelectorAll<HTMLElement>('[data-comment]')) last.set(span.dataset.comment!, span);
  const shown = [...last.keys()].flatMap((id) => note.comments.filter((c) => c.id === id));
  const marked = gone ? commentIds(note.doc, new Set()) : null;
  const list = [...shown, ...(marked ? note.comments.filter((c) => !marked.has(c.id)) : [])];
  if (!list.length) return null;
  shown.forEach((c, i) => last.get(c.id)!.after(el('sup', 'comment-no', `[${from + i + 1}]`)));
  const box = el('div', 'paper-comments');
  const ol = el('ol');
  ol.start = from + 1;
  for (const c of list) {
    const li = el('li');
    if (c.quote.trim()) li.append(el('i', '', `“${c.quote.trim()}”: `));
    li.append(c.text.trim(), c.done ? ' (done)' : '');
    ol.append(li);
  }
  box.append(el('h2', '', 'Comments'), ol);
  return box;
}

// ---- the whole --------------------------------------------------------------------------------------

export class Paper {
  readonly el: HTMLElement;
  private notes = 0;
  private answers = 0;
  private readonly end: { name: string; items: HTMLElement[] }[] = [];

  constructor(
    private readonly head: PrintHead,
    private readonly options: PrintOptions,
    private readonly help: PaperHelp,
  ) {
    this.el = el('div', `paper on-paper${options.black ? ' black-ink' : ''}${options.marks ? '' : ' no-marks'}`);
    this.el.style.setProperty('--note-size', `${options.size}pt`);
    if (head.front) {
      const front = el('section', 'paper-front');
      const ol = el('ol');
      head.front.forEach((name, i) => {
        const li = el('li');
        const a = el('a', '', name);
        a.href = `#paper-note-${i}`;
        li.append(a);
        ol.append(li);
      });
      front.append(el('h1', 'paper-title', head.title), ol);
      this.el.append(front);
    }
  }

  add(note: PrintNote): void {
    const section = el('section', 'paper-note');
    section.id = `paper-note-${this.notes}`;
    section.dataset.font = note.font;
    this.notes += 1;
    if (note.title.trim()) section.append(el('h1', 'paper-title', note.title.trim()));
    const dom = body(note, this.help);
    heads(dom);
    if (note.spacing) {
      section.dataset.spaced = '';
      section.style.setProperty('--note-spacing', `${note.spacing / 100}em`);
      keepHindi(dom);
    }
    if (note.room) section.dataset.room = '';
    const moved = this.answersOf(dom);
    // An answer that goes to the end takes the note's spacing and room with it.
    for (const item of moved) {
      if (note.spacing) {
        item.dataset.spaced = '';
        item.style.setProperty('--note-spacing', `${note.spacing / 100}em`);
      }
      if (note.room) item.dataset.room = '';
    }
    section.append(dom);
    const said = comments(note, [dom], true, 0);
    if (said) section.append(said);
    this.el.append(section);
    if (!moved.length) return;
    // A comment on words of an answer goes to the end with it: it may tell the answer.
    const there = comments(note, moved, false, said?.querySelectorAll('li').length ?? 0);
    this.end.push({ name: note.name, items: there ? [...moved, there] : moved });
  }

  /** Leaves the answers out, or takes them out of the note for the end, and answers those. */
  private answersOf(dom: HTMLElement): HTMLElement[] {
    const how = this.options.answers;
    const items: HTMLElement[] = [];
    if (how === 'shown') return items;
    // In the order of the page; one inside another comes after it, and is moved out of it in its turn.
    for (const answer of dom.querySelectorAll('.answer')) {
      const inner = answer.querySelector(':scope > .answer-body');
      inner?.remove();
      if (how !== 'end' || !inner) continue;
      this.answers += 1;
      const label = `Answer ${this.answers}`;
      answer.querySelector(':scope > .answer-line')?.append(el('span', 'answer-no', label));
      const item = el('div', 'paper-answer');
      const words = el('div', 'note');
      words.append(...inner.childNodes);
      item.append(el('p', 'answer-head', label), words);
      items.push(item);
    }
    return items;
  }

  /** After the last note: the answers, if they stand at the end. */
  finish(): void {
    if (!this.end.length) return;
    const section = el('section', 'paper-answers');
    section.append(el('h1', 'paper-title', 'Answers'));
    for (const group of this.end) {
      if (this.head.several) section.append(el('h2', 'answers-of', group.name));
      section.append(...group.items);
    }
    this.el.append(section);
  }

  /** Waits for every letter shape and picture. The paper must stand in the page. A picture or drawing that is
      higher than a page is made smaller, so that none is cut in two. */
  async ready(): Promise<void> {
    const sizes = ['400 11pt "Noto Sans Devanagari"', '700 11pt "Noto Sans Devanagari"', '400 11pt Archivo'];
    await Promise.all(sizes.map((f) => document.fonts.load(f, 'कa').catch(() => [])));
    const late = new Promise<void>((done) => {
      setTimeout(done, PATIENCE);
    });
    await Promise.all(
      [...this.el.querySelectorAll('img')].map((img) =>
        Promise.race([
          img.decode().catch(() => {
            const chip = el('span', 'pic-says', 'This picture is not on this computer');
            img.parentElement?.replaceWith(chip);
            chip.parentElement?.classList.add('is-missing');
          }),
          late,
        ]),
      ),
    );
    // One after another: each file is opened to be drawn.
    for (const box of this.el.querySelectorAll<HTMLElement>('.print-video')) {
      const first = box.dataset.video ? await firstPicture(this.help.fileUrl(box.dataset.video)) : null;
      if (!first) continue;
      box.prepend(first.picture);
      box.querySelector('.print-video-says')!.append(`, ${timeName(first.seconds)}`);
    }
    await document.fonts.ready;
    const tallest = (TALLEST_MM / 25.4) * 96;
    for (const shape of this.el.querySelectorAll<HTMLElement>('.pic-frame img, .drawing-ink, .print-video canvas')) {
      const box = shape.closest<HTMLElement>('.pic, .drawing, .print-video')!;
      const height = shape.getBoundingClientRect().height;
      // The rect and the width are both as seen, also in a preview that is shown smaller.
      if (height > tallest * scaleOf(box)) box.style.width = `${(box.offsetWidth * tallest * scaleOf(box)) / height}px`;
    }
  }
}

/** How much smaller than its real size something is shown: 1 on paper. */
const scaleOf = (node: HTMLElement) => node.getBoundingClientRect().width / (node.offsetWidth || 1) || 1;
