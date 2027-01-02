/* What comes in by Ctrl+V or by dropping, in this order:
     1. from Aven itself: as it was
     2. HTML, when it is more than a lone picture: cleaned and read into the note's own blocks
     3. picture files and other files: kept in the library and put at the caret
     4. plain text: Markdown if it is clearly that, else a paragraph for each line
   Ctrl+Shift+V is always plain. Pictures and files take a moment to be written: a grey box holds their place,
   typing goes on, and they come in as one step of undo. */

import { Extension, type Editor } from '@tiptap/core';
import { closeHistory, undo } from '@tiptap/pm/history';
import { Fragment, Node as PMNode, Slice } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { DocNode } from '../../shared/doc/types';
import { MAX_FILE, sizeName, type Taken, type TakeResult } from '../../shared/files';
import { mended } from '../../shared/paste/broken';
import { convert } from '../../shared/paste/html';
import { markdownBlocks, isMarked, plainBlocks } from '../../shared/paste/plain';
import { letter, wordDone } from '../composing';
import { stepPastBox } from '../pen/boxes';
import { readDom } from './readDom';

export interface PasteHost {
  addBytes: (bytes: Uint8Array, name: string) => Promise<Taken>;
  takeFiles: (files: File[]) => Promise<TakeResult & { without: number[] }>;
  /** Whether the window plays this file as a video; what it says of itself is then kept. */
  playsVideo: (id: string) => Promise<boolean>;
  /** Whether text from a PDF is tidied by itself (Settings, Writing). */
  tidyOn: () => boolean;
  say: (text: string, action?: { label: string; run: () => void }) => void;
  /** The note that stands in the editor. */
  note: () => { id: string; notebookId: string } | null;
  /** Blocks for a note that is no longer in the editor. */
  append: (noteId: string, notebookId: string, blocks: DocNode[]) => Promise<void>;
}

interface Waiting {
  id: number;
  from: number;
  to: number;
  /** The grey boxes, by their size in px. */
  boxes: { width: number; height: number }[];
}
type Ask = { add: Waiting } | { done: number } | { sized: number; boxes: Waiting['boxes'] };
interface PasteState {
  waiting: Waiting[];
}
export const pasteKey = new PluginKey<PasteState>('paste');

/** Pictures and files still being written: closing waits for them. */
const pending = new Set<Promise<unknown>>();
export const pastesDone = (): Promise<unknown> => Promise.allSettled(pending);

let number = 0;
/** Whether the next paste is plain: Ctrl+Shift+V, or "Paste as plain text". */
let plain = false;
export const pastePlain = (yes: boolean): void => {
  plain = yes;
};

const inVisibleLine = (state: EditorState) => state.selection.$from.parent.type.name === 'detailsSummary';
const inCode = (state: EditorState) => Boolean(state.selection.$from.parent.type.spec.code);

/** The blocks as the editor's nodes, or null if it would not take them: then the words come as plain text. */
function nodesOf(view: EditorView, blocks: DocNode[]): PMNode[] | null {
  try {
    const nodes = blocks.map((b) => view.state.schema.nodeFromJSON(b));
    nodes.forEach((n) => n.check());
    return nodes;
  } catch {
    return null;
  }
}

/** Where the first of `nodes` stands, and where the last one ends; null if they did not go in as they were. */
function placeOf(doc: PMNode, nodes: PMNode[]): { from: number; to: number } | null {
  let from = -1;
  doc.descendants((node, pos) => {
    if (node === nodes[0]) from = pos;
    return from < 0 && !node.isTextblock;
  });
  if (from < 0) return null;
  let to: number = from;
  for (const node of nodes) {
    if (doc.nodeAt(to) !== node) return null;
    to += node.nodeSize;
  }
  return { from, to };
}

/** The visible line of a hidden answer holds words only. A picture put into it would tear the answer from its
    question, so pictures, files and links to notes go into a line of their own above it. */
function putInVisibleLine(tr: Transaction, nodes: PMNode[]) {
  const { schema } = tr.doc.type;
  const lines: PMNode[][] = [];
  const others: PMNode[] = [];
  /** A drawing box or a divider: a block of its own, which goes above as it is. */
  const whole: PMNode[] = [];
  const visit = (n: PMNode) => {
    if (n.isBlock && n.isLeaf) return void whole.push(n);
    if (!n.isTextblock) return n.forEach(visit);
    const line: PMNode[] = [];
    n.forEach((c) => {
      if (c.isText) line.push(schema.text(c.text!.replace(/\s*\n\s*/g, ' '), c.marks));
      else if (c.type.name === 'hardBreak') line.push(schema.text(' '));
      else others.push(c);
    });
    if (line.some((c) => c.text!.trim())) lines.push(line);
  };
  nodes.forEach(visit);
  const { $from } = tr.selection;
  const above = $from.before($from.depth - 1);
  const words = lines.flatMap((line, i) => (i ? [schema.text(' '), ...line] : line));
  // With no words among it, the chosen ones stay.
  if (words.length) tr.replaceSelection(new Slice(Fragment.from(words), 0, 0));
  if (others.length || whole.length)
    tr.insert(above, [...(others.length ? [schema.nodes.paragraph!.create(null, others)] : []), ...whole]);
}

/** Puts blocks over the selection. `apart`: as blocks of their own, never joined to the words at the caret. */
function put(view: EditorView, nodes: PMNode[], apart: boolean, range?: { from: number; to: number }) {
  const { state } = view;
  // With a drawing box chosen it goes after the box, in the same step.
  const tr = closeHistory((!range && stepPastBox(state)) || state.tr);
  if (range) tr.setSelection(TextSelection.between(tr.doc.resolve(range.from), tr.doc.resolve(range.to)));
  if (tr.selection.$from.parent.type.name === 'detailsSummary') putInVisibleLine(tr, nodes);
  else if (nodes.length === 1 && nodes[0]!.type.name === 'paragraph' && !apart)
    tr.replaceSelection(new Slice(Fragment.from(nodes[0]!.content), 0, 0));
  else {
    const open = (n: PMNode) => (!apart && n.type.name === 'paragraph' ? 1 : 0);
    tr.replaceSelection(new Slice(Fragment.from(nodes), open(nodes[0]!), open(nodes[nodes.length - 1]!)));
  }
  view.dispatch(tr.scrollIntoView());
  return tr;
}

/** Text that a PDF broke is tidied as a step of its own, so that one undo shows it as it came. `at` is where
    the raw text stands. */
function offerTidy(
  view: EditorView,
  host: PasteHost,
  at: { from: number; to: number } | null,
  good: DocNode[],
  auto: boolean,
) {
  const nodes = at && nodesOf(view, good);
  if (!at || !nodes) return;
  const apply = () => {
    view.dispatch(closeHistory(view.state.tr).replaceWith(at.from, at.to, nodes).scrollIntoView());
    view.dispatch(closeHistory(view.state.tr));
  };
  const rawDoc = view.state.doc;
  const changed = 'The words were changed since. Ctrl+Z goes back step by step.';
  if (auto) {
    apply();
    const tidied = view.state.doc;
    host.say('Lines joined and bullets made', {
      label: 'Undo',
      run: () => {
        if (view.state.doc !== tidied) return host.say(changed);
        // The press on the toast took the keys from the note.
        view.focus();
        undo(view.state, view.dispatch);
      },
    });
  } else
    host.say('This looks like text from a PDF', {
      label: 'Tidy up',
      run: () => {
        if (view.state.doc !== rawDoc) return host.say(changed);
        view.focus();
        apply();
      },
    });
}

/** Text or pages: in, and offered for tidying. */
function insertRead(view: EditorView, host: PasteHost, blocks: DocNode[], how: { tidy: 'auto' | 'offer' | 'none' }) {
  const good = how.tidy === 'none' ? null : mended(blocks);
  const nodes = nodesOf(view, blocks);
  if (!nodes) return false;
  // Looked for in the change itself: after it, the blocks are given ids and are other objects.
  const inserted = put(view, nodes, good !== null);
  view.dispatch(closeHistory(view.state.tr));
  if (good) offerTidy(view, host, placeOf(inserted.doc, nodes), good, how.tidy === 'auto' && host.tidyOn());
  return true;
}

/** How big a grey box stands for a picture: its own size, no wider than the page. */
async function boxOf(view: EditorView, file: Blob): Promise<{ width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const column = view.dom.clientWidth || 600;
    const k = Math.min(1, column / bitmap.width);
    const box = { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) };
    bitmap.close();
    return box;
  } catch {
    return { width: 240, height: 40 };
  }
}

/** Holds a place while `work` writes, then puts what it made there; if another note is open by then, at the
    end of the note it was pasted into. */
function later(
  view: EditorView,
  host: PasteHost,
  range: { from: number; to: number },
  boxes: Waiting['boxes'],
  work: () => Promise<DocNode[]>,
  /** Called where nothing came of it. */
  nothing?: () => void,
): number {
  const note = host.note();
  const id = (number += 1);
  const was = view.state.doc.slice(range.from, range.to);
  const tr = view.state.tr.setMeta(pasteKey, { add: { id, ...range, boxes } } satisfies Ask);
  // Typing goes on after the box.
  tr.setSelection(TextSelection.near(tr.doc.resolve(range.to)));
  view.dispatch(tr);
  const run = work()
    .then(async (blocks) => {
      await wordDone(view);
      const held = pasteKey.getState(view.state)?.waiting.find((w) => w.id === id);
      if (!held) {
        if (note && blocks.length) {
          await host.append(note.id, note.notebookId, blocks);
          host.say('What you pasted is at the end of the note you pasted it into');
        }
        return;
      }
      const nodes = blocks.length ? nodesOf(view, blocks) : null;
      const done = view.state.tr.setMeta(pasteKey, { done: id } satisfies Ask);
      view.dispatch(done);
      if (!nodes) return nothing?.();
      // Words chosen when it was pasted are replaced, unless they were changed meanwhile.
      const same = view.state.doc.slice(held.from, held.to).eq(was);
      const at = same ? { from: held.from, to: held.to } : { from: held.from, to: held.from };
      const caret = view.state.selection;
      const moved = !(caret.empty && caret.from === at.to);
      const bookmark = caret.getBookmark();
      const inserted = put(view, nodes, false, at);
      // Where one had gone on writing meanwhile, the caret stays.
      if (moved) {
        const back = bookmark.map(inserted.mapping).resolve(view.state.doc);
        view.dispatch(view.state.tr.setSelection(back));
      }
      view.dispatch(closeHistory(view.state.tr));
    })
    .catch(() => {
      if (pasteKey.getState(view.state)?.waiting.some((w) => w.id === id))
        view.dispatch(view.state.tr.setMeta(pasteKey, { done: id } satisfies Ask));
      host.say('That could not be added. Nothing in the note was changed.');
    });
  pending.add(run);
  void run.finally(() => pending.delete(run));
  return id;
}

const paragraphs = (nodes: DocNode[]): DocNode[] =>
  nodes.length
    ? [{ type: 'paragraph', content: nodes.flatMap((n, i) => (i ? [{ type: 'text', text: ' ' }, n] : [n])) }]
    : [];

const nodeFor = (f: Taken, plays: boolean): DocNode =>
  f.picture
    ? { type: 'picture', attrs: { id: f.id, caption: '' } }
    : { type: plays ? 'video' : 'attachment', attrs: { id: f.id, name: f.name } };
/** A video the window cannot play comes as a file, as any other. */
const nodesFor = async (host: PasteHost, files: Taken[]): Promise<DocNode[]> => {
  const out: DocNode[] = [];
  for (const f of files) out.push(nodeFor(f, Boolean(f.video) && (await host.playsVideo(f.id).catch(() => false))));
  return out;
};
const tooLargeWords = (names: string[]) => `Larger than 200 MB, so not added: ${names.join(', ')}`;

/** Files of the clipboard or of a drop, kept and put at `range`. */
function insertFiles(view: EditorView, host: PasteHost, files: File[], range: { from: number; to: number }) {
  // Its place is held at once. How large a picture is takes a moment to know, and meanwhile one may type, or go
  // to another note.
  const id = later(view, host, range, [{ width: 160, height: 24 }], async () => {
    const taken = await host.takeFiles(files);
    const tooLarge = [...taken.tooLarge];
    const failed = [...taken.failed];
    const all = [...taken.files];
    for (const i of taken.without) {
      const file = files[i]!;
      if (file.size > MAX_FILE) tooLarge.push(`${file.name} (${sizeName(file.size)})`);
      else
        await host
          .addBytes(new Uint8Array(await file.arrayBuffer()), file.name || 'picture.png')
          .then((t) => all.push(t))
          .catch(() => failed.push(file.name));
    }
    if (tooLarge.length) host.say(tooLargeWords(tooLarge));
    else if (failed.length) host.say(`Could not be added: ${failed.join(', ')}`);
    return paragraphs(await nodesFor(host, all));
  });
  const images = files.filter((f) => f.type.startsWith('image/'));
  void Promise.all(images.slice(0, 20).map((f) => boxOf(view, f))).then((boxes) => {
    const waits = pasteKey.getState(view.state)?.waiting.some((w) => w.id === id);
    if (boxes.length && waits && !view.composing)
      view.dispatch(view.state.tr.setMeta(pasteKey, { sized: id, boxes } satisfies Ask));
  });
}

/** Pictures that came inside the pasted text itself are kept before the text goes in. */
async function keepInside(host: PasteHost, blocks: DocNode[]): Promise<{ blocks: DocNode[]; lost: number }> {
  let lost = 0;
  const visit = async (n: DocNode): Promise<DocNode | null> => {
    const src = n.type === 'picture' ? String(n.attrs?.src ?? '') : '';
    if (src.startsWith('data:')) {
      try {
        const raw = atob(src.slice(src.indexOf(',') + 1));
        const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
        const taken = await host.addBytes(bytes, 'picture');
        return { ...n, attrs: { ...n.attrs, id: taken.id, src: null } };
      } catch {
        lost += 1;
        return null;
      }
    }
    if (!n.content) return n;
    const content: DocNode[] = [];
    for (const child of n.content) {
      const kept = await visit(child);
      if (kept) content.push(kept);
    }
    const { content: _, ...rest } = n;
    return content.length || n.type !== 'paragraph' ? { ...rest, content } : null;
  };
  const out: DocNode[] = [];
  for (const b of blocks) {
    const kept = await visit(b);
    if (kept) out.push(kept);
  }
  return { blocks: out, lost };
}

const hasData = (blocks: DocNode[]): boolean => JSON.stringify(blocks).includes('"src":"data:');
/** Only one picture and no words. */
const lonePicture = (blocks: DocNode[]): boolean =>
  blocks.length === 1 && blocks[0]!.content?.length === 1 && blocks[0]!.content[0]!.type === 'picture';

const lostWords = (lost: number) =>
  `${lost === 1 ? 'A picture' : `${lost} pictures`} could not come with the text. Copy each one by itself.`;

/** HTML from elsewhere. False: there is nothing in it to put in, and what else there is must do. */
function insertHtml(view: EditorView, host: PasteHost, html: string, files: File[]): boolean {
  const { blocks, lost } = convert(readDom(html));
  const picturesOnly = !blocks.length || lonePicture(blocks);
  if (picturesOnly && files.some((f) => f.type.startsWith('image/'))) return false;
  if (!blocks.length) return false;
  if (hasData(blocks)) {
    const { from, to } = view.state.selection;
    later(view, host, { from, to }, [{ width: 240, height: 40 }], async () => {
      const kept = await keepInside(host, blocks);
      if (lost + kept.lost) host.say(lostWords(lost + kept.lost));
      return kept.blocks;
    });
    return true;
  }
  if (!insertRead(view, host, blocks, { tidy: 'auto' })) return false;
  if (lost) host.say(lostWords(lost));
  return true;
}

const own = (html: string) => html.includes('data-aven') || html.includes('data-chip="noteLink"');

function handlePaste(view: EditorView, host: PasteHost, data: DataTransfer, slice: Slice): boolean {
  const asPlain = plain;
  plain = false;
  const html = data.getData('text/html');
  const text = data.getData('text/plain');
  const files = [...data.files];
  if (inCode(view.state)) return !text; // the editor puts plain text into code by itself
  const past = stepPastBox(view.state);
  if (past) {
    // The editor's own way would put it over the chosen box. What it would take is put after it here.
    const oneLine = text && !isMarked(text) && plainBlocks(text).length < 2;
    if (own(html)) return (view.dispatch(past.replaceSelection(slice).scrollIntoView()), true);
    if (oneLine && !files.length && (asPlain || !html))
      return (view.dispatch(past.insertText(text).scrollIntoView()), true);
    // Pictures and files are written first: their place is made now, after the box.
    if ((files.length && !html) || html.includes('data:')) view.dispatch(past);
  }
  if (asPlain) {
    if (!text) return true;
    const blocks = plainBlocks(text);
    if (blocks.length > 1) return insertRead(view, host, blocks, { tidy: 'offer' });
    // Not left to the editor: it would take the HTML when this came from the menu, and its own paste would read signs
    // and addresses as looks. Plain is the words as they stand.
    const line = blocks[0]?.content?.[0]?.text ?? text.replace(/[\r\n]+/g, '');
    view.dispatch(view.state.tr.insertText(line).scrollIntoView());
    return true;
  }
  if (own(html)) {
    if (!inVisibleLine(view.state) || !slice.content.childCount) return false;
    const inline = slice.content.firstChild!.isInline;
    const { paragraph } = view.state.schema.nodes;
    put(view, inline ? [paragraph!.create(null, slice.content)] : [...slice.content.content], false);
    return true;
  }
  if (html && insertHtml(view, host, html, files)) return true;
  if (files.length) {
    const { from, to } = view.state.selection;
    insertFiles(view, host, files, { from, to });
    return true;
  }
  if (!text) return false;
  if (isMarked(text)) return insertRead(view, host, markdownBlocks(text), { tidy: 'none' });
  const blocks = plainBlocks(text);
  // One line goes in by the editor's own way, in the look of the words around it.
  return blocks.length > 1 ? insertRead(view, host, blocks, { tidy: 'auto' }) : false;
}

function handleDrop(view: EditorView, host: PasteHost, event: DragEvent): boolean {
  const data = event.dataTransfer;
  if (!data) return false;
  const files = [...data.files];
  const html = data.getData('text/html');
  if (!files.length && (!html || own(html))) return false;
  if (!view.editable) return true;
  const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.doc.content.size;
  if (!files.length && view.state.doc.resolve(at).parent.type.spec.code) return false; // plain words, by the editor
  view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at))));
  view.focus();
  const { from, to } = view.state.selection;
  if (files.length) {
    insertFiles(view, host, files, { from, to });
    return true;
  }
  return insertHtml(view, host, html, []);
}

function draw(state: PasteState, doc: PMNode): DecorationSet {
  return DecorationSet.create(
    doc,
    state.waiting.map((w) =>
      Decoration.widget(
        Math.min(w.to, doc.content.size),
        () => {
          const row = document.createElement('span');
          row.className = 'paste-wait';
          for (const box of w.boxes) {
            const el = row.appendChild(document.createElement('span'));
            el.style.width = `${box.width}px`;
            el.style.height = `${box.height}px`;
          }
          row.appendChild(letter());
          return row;
        },
        {
          side: -1,
          key: `paste-${w.id}-${w.boxes.map((b) => `${b.width}x${b.height}`).join()}`,
          ignoreSelection: true,
        },
      ),
    ),
  );
}

export const Paste = Extension.create<{ host: PasteHost | null }>({
  name: 'pasting', // "paste" is TipTap's own
  priority: 900,
  addOptions: () => ({ host: null }),
  addProseMirrorPlugins() {
    const { host } = this.options;
    if (!host) return [];
    return [
      new Plugin<PasteState>({
        key: pasteKey,
        state: {
          init: () => ({ waiting: [] }),
          apply(tr, old) {
            const ask = tr.getMeta(pasteKey) as Ask | undefined;
            let waiting = old.waiting;
            if (tr.docChanged)
              waiting = waiting.map((w) => ({
                ...w,
                // What is typed at the box stays behind it.
                from: tr.mapping.map(w.from, -1),
                to: tr.mapping.map(w.to, -1),
              }));
            if (ask && 'add' in ask) waiting = [...waiting, ask.add];
            if (ask && 'sized' in ask)
              waiting = waiting.map((w) => (w.id === ask.sized ? { ...w, boxes: ask.boxes } : w));
            if (ask && 'done' in ask) waiting = waiting.filter((w) => w.id !== ask.done);
            return waiting === old.waiting ? old : { waiting };
          },
        },
        props: {
          decorations(state) {
            const s = pasteKey.getState(state);
            return s?.waiting.length ? draw(s, state.doc) : null;
          },
          handleDOMEvents: {
            keydown: (_view, event) => {
              // By its place too: on a Hindi keyboard that key says "न".
              plain = event.ctrlKey && event.shiftKey && (event.code === 'KeyV' || event.key.toLowerCase() === 'v');
              return false;
            },
          },
          handlePaste: (view, event, slice) =>
            view.editable && event.clipboardData ? handlePaste(view, host, event.clipboardData, slice) : false,
          handleDrop: (view, event, _slice, moved) => (moved ? false : handleDrop(view, host, event)),
        },
      }),
    ];
  },
});

/** Files dropped beside the words, on the empty page: they go to the end of the note. */
export function dropAtEnd(editor: Editor, files: File[]): void {
  const host = hostOf(editor);
  const { view } = editor;
  if (!view.editable || !files.length) return;
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
  view.focus();
  insertFiles(view, host, files, { from: view.state.selection.from, to: view.state.selection.to });
}

/** Asks for files and puts them where the caret stood when they were asked for. To copy a large one takes a while, and
    meanwhile one types on, chooses other words or goes to another note: its place is held from the start, and what is
    under the caret by then has nothing to do with it. */
export function insertAsked(editor: Editor, asking: () => Promise<TakeResult | null>, say: PasteHost['say']): void {
  const host = hostOf(editor);
  const { view } = editor;
  const note = host.note();
  const { doc, selection } = view.state;
  const asked = async (): Promise<DocNode[]> => {
    const taken = await asking();
    if (!taken) return [];
    sayMissing(taken, say);
    return paragraphs(await nodesFor(host, taken.files));
  };
  if (stepPastBox(view.state)) {
    // After a chosen drawing box there may be no line yet to hold a place in.
    void asked().then(async (blocks) => {
      if (!blocks.length) return;
      if (note && host.note()?.id !== note.id) return host.append(note.id, note.notebookId, blocks);
      const nodes = nodesOf(view, blocks);
      if (!nodes) return;
      view.focus();
      put(view, nodes, false);
      view.dispatch(closeHistory(view.state.tr));
    });
    return;
  }
  const { from, to } = selection;
  view.focus();
  // No file was chosen: the words that were chosen are chosen again, unless something was done since.
  const back = () => {
    if (view.state.doc === doc) view.dispatch(view.state.tr.setSelection(selection));
  };
  later(view, host, { from, to }, [{ width: 160, height: 24 }], asked, back);
}

const sayMissing = (taken: TakeResult, say: PasteHost['say']) => {
  if (taken.tooLarge.length) say(tooLargeWords(taken.tooLarge));
  else if (taken.failed.length) say(`Could not be added: ${taken.failed.join(', ')}`);
};

const hostOf = (editor: Editor): PasteHost =>
  (editor.extensionManager.extensions.find((e) => e.name === 'pasting')!.options as { host: PasteHost }).host;
