/* What can be done with a chosen picture or a file chip. Each change to the note is one step of undo;
   looking, copying and saving change nothing. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection } from '@tiptap/pm/state';
import { penKey } from '../../editor/pen/penLayer';
import { chosenPicture } from '../../editor/plugins/pictureView';
import { pathsOf, type Stroke } from '../../shared/ink/draw';
import { couldNot } from '../../shared/trouble';
import { ask } from '../state/ask';
import { library } from '../state/library';
import { asTrouble } from '../state/trouble';
import { say } from './pasteHost';

const failed = (e: unknown) => say(couldNot(asTrouble(e).why));

export function resize(editor: Editor, pos: number, width: number): void {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  const tr = closeHistory(editor.state.tr).setNodeMarkup(pos, null, { ...node.attrs, width, px: null }, node.marks);
  tr.setSelection(NodeSelection.create(tr.doc, pos));
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
}

export function remove(editor: Editor, pos: number): void {
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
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

const ENDINGS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

export async function saveAs(id: string, name: string): Promise<void> {
  try {
    const [file] = await library.filesInfo([id]);
    let as = name || file?.name || 'picture';
    const ending = ENDINGS[file?.mime ?? ''];
    if (ending && !/\.[a-z0-9]{2,5}$/i.test(as)) as = `${as}.${ending}`;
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
