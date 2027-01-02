import type { Editor } from '@tiptap/core';
import { Node as PMNode } from '@tiptap/pm/model';
import { EditorState, Selection } from '@tiptap/pm/state';
import type { DocNode, NoteDoc } from '../shared/doc/types';
import { shortId, WITH_ID } from '../shared/doc/ids';

/* A heading without an id gets one made from its own words, the same at every opening: what is remembered of its
   fold must find it again, also in a note that has never been written in. */
function headingId(node: DocNode, taken: ReadonlySet<string>): string {
  const words = JSON.stringify([node.attrs?.level, node.content?.map((n) => n.text ?? n.type)]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < words.length; i += 1) hash = Math.imul(hash ^ words.charCodeAt(i), 0x01000193) >>> 0;
  let n = 0;
  // No random id has a "-", so none of these is ever one of those.
  while (taken.has(`h-${hash.toString(36)}-${n}`)) n += 1;
  return `h-${hash.toString(36)}-${n}`;
}

/** Gives every block that lacks one an id, and any copied id a new one. */
export function withIds(doc: NoteDoc): NoteDoc {
  const seen = new Set<string>();
  const visit = (node: DocNode): DocNode => {
    const next: DocNode = node.content ? { ...node, content: node.content.map(visit) } : node;
    if (!WITH_ID.includes(node.type)) return next;
    const own = node.attrs?.bid as string | undefined;
    const bid = own && !seen.has(own) ? own : node.type === 'heading' && !own ? headingId(node, seen) : shortId();
    seen.add(bid);
    return { ...next, attrs: { ...next.attrs, bid } };
  };
  return { ...doc, content: doc.content.map(visit) };
}

/** The same note, where each heading without an id has the one the editor gives it. That one is made from the words and
    from how many like it stand above, so it is written down before any words or headings are changed past the editor:
    else a link to one heading would lead to another that says the same. */
export function withHeadingIds(doc: NoteDoc): NoteDoc {
  const lacks = (n: DocNode): boolean => (n.type === 'heading' ? !n.attrs?.bid : (n.content ?? []).some(lacks));
  if (!doc.content.some(lacks)) return doc;
  const visit = (node: DocNode, named: DocNode): DocNode => {
    if (!lacks(node)) return node;
    if (node.type === 'heading') return { ...node, attrs: { ...node.attrs, bid: named.attrs!.bid } };
    return { ...node, content: node.content!.map((child, i) => visit(child, named.content![i]!)) };
  };
  return visit(doc as DocNode, withIds(doc) as DocNode) as NoteDoc;
}

/** The note as the editor holds it. Null: it has something in it that this Aven does not know, as a newer one made it.
    Such a note is not shown at all: shown without that, it would be saved without it. */
export function nodeOf(editor: Editor, doc: NoteDoc): PMNode | null {
  try {
    return editor.state.schema.nodeFromJSON(withIds(doc));
  } catch {
    return null;
  }
}

const openNow = new WeakMap<Editor, symbol>();

/** Shows another note in the same editor.
    - The undo history starts empty, so undo can never reach into another note.
    - Every block has its id BEFORE the first key press. An id added while a Hindi
      letter is being composed redraws the line and types that letter twice.
   It answers with the way to read this note's words. Once another note is open that
   way is closed: it throws, so one note's words can never be saved as another's. */
export function openDoc(editor: Editor, doc: NoteDoc | PMNode): () => NoteDoc {
  const { schema, plugins } = editor.state;
  const node = doc instanceof PMNode ? doc : schema.nodeFromJSON(withIds(doc));
  // The caret begins in words. A note that begins with a drawing box would else open with that box chosen, unseen.
  const selection = Selection.findFrom(node.resolve(0), 1, true) ?? undefined;
  editor.view.updateState(EditorState.create({ schema, doc: node, plugins, ...(selection ? { selection } : {}) }));
  // Tells the toolbar to look again. It changes nothing in the note, so nothing is saved.
  editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false));
  const mine = Symbol('open note');
  openNow.set(editor, mine);
  return () => {
    if (openNow.get(editor) !== mine) throw new Error('Another note is open now');
    return editor.getJSON() as NoteDoc;
  };
}
