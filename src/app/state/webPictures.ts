/* Getting web pictures, on a press and only then. What was got goes into the note that asked, as one step of
   undo, also if another note is open by then. Why one did not come is kept by its address, beside the notes
   (the setting `pictureFails`): failing to get a picture changes no note. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { create } from 'zustand';
import type { Node as PMNode } from '@tiptap/pm/model';
import { SMALL, type WebPicture, type WebWhy } from '../../shared/files';
import { useApp } from './app';
import { wordDone } from '../../editor/composing';
import { ask } from './ask';
import { library } from './library';
import { written } from './savers';
import { shown } from './shown';

/** How many are asked for at a time. */
const AT_ONCE = 4;

const useGetting = create<{ addresses: ReadonlySet<string> }>(() => ({ addresses: new Set() }));

const fails = (): Record<string, WebWhy> => (useApp.getState().settings.pictureFails ?? {}) as Record<string, WebWhy>;

export const webState = (address: string): 'getting' | WebWhy | null =>
  useGetting.getState().addresses.has(address) ? 'getting' : (fails()[address] ?? null);

export function watchWeb(again: () => void): () => void {
  const a = useGetting.subscribe(again);
  const b = useApp.subscribe((s, before) => {
    if (s.settings.pictureFails !== before.settings.pictureFails) again();
  });
  return () => {
    a();
    b();
  };
}

export interface Chip {
  pos: number;
  node: PMNode;
  address: string;
}

/** The pictures of a note that are still on the web. */
export function chipsIn(doc: PMNode): Chip[] {
  const out: Chip[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'picture' && !node.attrs.id && node.attrs.src)
      out.push({ pos, node, address: String(node.attrs.src) });
  });
  return out;
}

/** Known to be a button or a counting pixel, from the width the page gave. */
const knownSmall = (node: PMNode): boolean => node.attrs.px !== null && Number(node.attrs.px) < SMALL;

const say = (text: string) => useApp.getState().set({ toast: { text } });
const many = (n: number, one: string, more: string) => (n === 1 ? `1 ${one}` : `${n} ${more}`);

/** One press: `all` gets every chip but the small ones, else the one at `address`. */
async function get(editor: Editor, addresses: string[], all: boolean): Promise<void> {
  const note = shown.note;
  const wanted = [...new Set(addresses)].filter((a) => !useGetting.getState().addresses.has(a));
  if (!note || !wanted.length) return;
  useGetting.setState({ addresses: new Set([...useGetting.getState().addresses, ...wanted]) });
  const results = new Map<string, WebPicture>();
  const queue = [...wanted];
  const worker = async () => {
    for (let address = queue.shift(); address; address = queue.shift()) {
      const result = await ask('web.picture', address, all ? SMALL : 0).catch((): WebPicture => ({
        ok: false,
        why: 'unreachable',
      }));
      results.set(address, result);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));

  const got = [...results].flatMap(([src, r]) => (r.ok ? [{ src, id: r.id }] : []));
  const why = { ...fails() };
  for (const [address, r] of results) {
    if (r.ok) delete why[address];
    else why[address] = r.why;
  }
  useApp.getState().setSetting('pictureFails', why);
  useGetting.setState({
    addresses: new Set([...useGetting.getState().addresses].filter((a) => !results.has(a))),
  });
  if (got.length) await place(editor, note.id, got);

  const failed = [...results.values()].filter((r) => !r.ok && r.why !== 'small').length;
  const small = [...results.values()].filter((r) => !r.ok && r.why === 'small').length;
  if (!all) return;
  const parts = [`${many(got.length, 'picture', 'pictures')} got`];
  if (failed) parts.push(`${failed} could not be got; each says why`);
  if (small) parts.push(`${many(small, 'very small one', 'very small ones')} left out`);
  say(parts.join('. '));
}

async function place(editor: Editor, noteId: string, got: { src: string; id: string }[]) {
  const ids = new Map(got.map((g) => [g.src, g.id]));
  await wordDone(editor.view);
  // Also while the pen is on: written past the editor, its next save would make a second copy of the note.
  if (shown.note?.id === noteId) {
    const tr = closeHistory(editor.state.tr);
    for (const chip of chipsIn(editor.state.doc)) {
      const id = ids.get(chip.address);
      if (id) tr.setNodeMarkup(chip.pos, null, { ...chip.node.attrs, id }, chip.node.marks);
    }
    if (tr.docChanged) {
      editor.view.dispatch(tr);
      editor.view.dispatch(closeHistory(editor.state.tr));
    }
    return;
  }
  // Words of that note that still wait to be saved go first; while they cannot, its chips stay.
  if (!(await written(noteId))) return say('The pictures could not be put in yet. Press again later.');
  const filled = await library.putPictures(noteId, got);
  if (!filled) return;
  // Asked for again while this was on its way: it is read anew.
  if (useApp.getState().spot.noteId === noteId) useApp.getState().reopen();
  else say('The pictures were put into the note you got them for');
  void useApp.getState().refresh();
}

export const getPicture = (editor: Editor, address: string) => void get(editor, [address], false);

export function getAll(editor: Editor): void {
  editor.view.focus();
  const chips = chipsIn(editor.state.doc);
  const wanted = chips.filter((c) => !knownSmall(c.node)).map((c) => c.address);
  if (!wanted.length) say('Only very small pictures are left. Press "Get it" on one to have it.');
  else void get(editor, wanted, true);
}

/** Takes away every chip still on the web, as one step of undo. */
export function removeChips(editor: Editor): void {
  const chips = chipsIn(editor.state.doc);
  if (!chips.length) return;
  editor.view.focus();
  const tr = closeHistory(editor.state.tr);
  for (const chip of [...chips].reverse()) tr.delete(chip.pos, chip.pos + chip.node.nodeSize);
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
}
