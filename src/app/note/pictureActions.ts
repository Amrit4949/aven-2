/* What can be done with a chosen picture or a file chip. Each change to the note is one step of undo;
   looking, copying and saving change nothing. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Fragment, type Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { penKey } from '../../editor/pen/penLayer';
import { chosenPicture } from '../../editor/plugins/pictureView';
import { pathsOf, type Stroke } from '../../shared/ink/draw';
import { boxOfDrawing } from '../../shared/legacy/strokes';
import { lowestOf, type BoxStroke } from '../../shared/ink/box';
import { nameToSave } from '../../shared/files';
import { couldNot } from '../../shared/trouble';
import { ask } from '../state/ask';
import { library } from '../state/library';
import { asTrouble } from '../state/trouble';
import { say } from './pasteHost';

const failed = (e: unknown) => say(couldNot(asTrouble(e).why));

/** What stands at `pos`, if it is still the picture, file, recording or video with that id. An AI app may have put words
    in above it since its menu was opened: then something else stands there, and nothing is done. */
function still(editor: Editor, pos: number, id: string | null): PMNode | null {
  const node = pos <= editor.state.doc.content.size ? editor.state.doc.nodeAt(pos) : null;
  return node && !node.isText && node.isInline && (node.attrs.id ?? null) === id ? node : null;
}

export function resize(editor: Editor, pos: number, width: number, id: string | null): void {
  const node = still(editor, pos, id);
  if (!node) return;
  const tr = closeHistory(editor.state.tr).setNodeMarkup(pos, null, { ...node.attrs, width, px: null }, node.marks);
  tr.setSelection(NodeSelection.create(tr.doc, pos));
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
}

/** Chosen before it is changed: undo brings the caret back to where it was, and the page with it. */
export function choose(editor: Editor, pos: number): void {
  const { doc, tr } = editor.state;
  editor.view.dispatch(tr.setSelection(NodeSelection.create(doc, pos)));
}

export function remove(editor: Editor, pos: number, id: string | null): void {
  const node = still(editor, pos, id);
  if (!node) return;
  choose(editor, pos);
  editor.view.dispatch(
    closeHistory(editor.state.tr)
      .delete(pos, pos + node.nodeSize)
      .scrollIntoView(),
  );
  editor.view.dispatch(closeHistory(editor.state.tr));
  editor.view.focus();
}

export function caption(editor: Editor, pos: number): void {
  (editor.view.nodeDOM(pos) as HTMLElement | null)?.dispatchEvent(new Event('caption-focus'));
}

export function drawOn(editor: Editor, pos: number): void {
  const el = editor.view.nodeDOM(pos) as HTMLElement | null;
  el?.scrollIntoView({ block: 'nearest' });
  editor.view.dom.blur();
  if (!penKey.getState(editor.state)?.on) editor.commands.setPen({ on: true });
}

/** The picture with its pen marks, as it is seen, as PNG bytes. */
async function pngOf(editor: Editor, pos: number, node: PMNode): Promise<Uint8Array> {
  const img = (editor.view.nodeDOM(pos) as HTMLElement).querySelector('img') as HTMLImageElement;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 300;
  canvas.height = img.naturalHeight || 150;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  const k = canvas.width / 1000;
  const look = getComputedStyle(document.documentElement);
  g.lineCap = g.lineJoin = 'round';
  for (const stroke of (node.attrs.ink as (Stroke & { color: string })[] | null) ?? []) {
    const family = stroke.tool === 'pen' ? 'pen' : 'hl';
    g.strokeStyle = look.getPropertyValue(`--out-${family}-${stroke.color}`).trim();
    g.globalAlpha = stroke.tool === 'pen' ? 1 : 0.55;
    for (const path of pathsOf([stroke], 22, 10).paths) {
      g.lineWidth = path.width * k;
      g.save();
      g.scale(k, k);
      g.lineWidth = path.width;
      g.stroke(new Path2D(path.d));
      g.restore();
    }
  }
  const blob = await new Promise<Blob>((done, no) =>
    canvas.toBlob((b) => (b ? done(b) : no(new Error('No picture'))), 'image/png'),
  );
  return new Uint8Array(await blob.arrayBuffer());
}

/** Counts what was copied in the window: a picture that is ready late never takes the place of something newer. */
let copies = 0;

/** After Ctrl+C on a chosen picture. Its HTML is on the clipboard already; the picture itself joins it a moment
    later, for programs that take pictures only. */
export async function copyToo(editor: Editor): Promise<void> {
  const mine = (copies += 1);
  const chosen = chosenPicture(editor.state.selection);
  if (!chosen?.node.attrs.id) return;
  await copy(editor, chosen.pos, () => mine === copies);
}

export async function copy(editor: Editor, pos: number, wanted = () => true): Promise<void> {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  try {
    // With the HTML too, so that pasted into a note it is the same picture, with its caption and marks.
    const { dom } = editor.view.serializeForClipboard(NodeSelection.create(editor.state.doc, pos).content());
    const png = await pngOf(editor, pos, node);
    if (!wanted()) return;
    await ask('clip.picture', png, dom.innerHTML);
    say('Picture copied');
  } catch (e) {
    failed(e);
  }
}

export async function saveAs(id: string, name: string): Promise<void> {
  try {
    const [file] = await library.filesInfo([id]);
    const as = nameToSave(name || file?.name || 'picture', file?.mime ?? '');
    if (await ask('file.save', id, as)) say('Saved');
  } catch (e) {
    failed(e);
  }
}

export async function openFile(id: string, name: string): Promise<void> {
  try {
    await ask('file.open', id, name);
  } catch (e) {
    failed(e);
  }
}

/** An old drawing becomes a drawing box with its strokes, in one step of undo. The picture's file is only read,
    and words round the picture, its caption among them, stay. */
export async function editDrawing(editor: Editor, pos: number): Promise<void> {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  try {
    const facts = await library.drawingOf(String(node.attrs.id));
    const box = facts && boxOfDrawing(facts);
    // Changed or gone meanwhile: nothing is done.
    if (!box || editor.state.doc.nodeAt(pos) !== node) return;
    const { schema } = editor.state;
    const own = (node.attrs.ink as BoxStroke[] | null) ?? [];
    // What was drawn on the picture since may reach below it: the box is high enough for that too.
    const height = Math.max(box.height, Math.ceil(lowestOf(own) + 10));
    const drawing = schema.nodes.drawing!.create({ height, ink: [...box.ink, ...own] });
    const caption = String(node.attrs.caption ?? '');
    const blocks = caption ? [drawing, schema.nodes.paragraph!.create(null, schema.text(caption))] : [drawing];
    editor.view.focus();
    editor.view.dispatch(closeHistory(inPlaceOf(editor.state, pos, blocks)).scrollIntoView());
    editor.view.dispatch(closeHistory(editor.state.tr));
  } catch (e) {
    failed(e);
  }
}

/** The inline picture at `pos` replaced by blocks: they stand where it stood, and the words round it are parted
    there. In a heading, or where no block may part the line, they go after it. */
function inPlaceOf(state: EditorState, pos: number, blocks: PMNode[]): Transaction {
  const $pos = state.doc.resolve(pos);
  const line = $pos.parent;
  const size = line.nodeAt($pos.parentOffset)!.nodeSize;
  const { tr } = state;
  const at = (where: number) => {
    const $at = tr.doc.resolve(where);
    return $at.parent.canReplace($at.index(), $at.index(), Fragment.from(blocks));
  };
  tr.delete(pos, pos + size);
  const start = $pos.before();
  const end = tr.mapping.map($pos.after());
  const index = $pos.index($pos.depth - 1);
  if (line.content.size === size && $pos.node($pos.depth - 1).canReplace(index, index + 1, Fragment.from(blocks)))
    return tr.replaceWith(start, end, blocks);
  if ($pos.parentOffset === 0 && at(start)) return tr.insert(start, blocks);
  const rest = $pos.parentOffset + size < line.content.size;
  if (rest && line.type.name === 'paragraph' && $pos.parentOffset > 0) {
    tr.split(pos);
    if (at(pos + 1)) return tr.insert(pos + 1, blocks);
    return tr.insert(tr.doc.resolve(pos + 1).after(), blocks);
  }
  return tr.insert(end, blocks);
}
