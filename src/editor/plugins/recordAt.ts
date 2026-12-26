/* Where the caret was when a recording began, kept in its place while the note is written in. Nothing is drawn and
   nothing in the note is changed. */

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';

export interface RecordAt {
  pos: number;
  /** The words as they were then, and the block, to find the place again after the note was left. */
  doc: PMNode;
  bid: string | null;
  offset: number;
}
export const recordAtKey = new PluginKey<RecordAt | null>('recordAt');
/** A recording is running: a second one cannot be started. */
export const recordingNow = { on: false };

export function markAt(doc: PMNode, pos: number): RecordAt {
  const $pos = doc.resolve(pos);
  return { pos, doc, bid: ($pos.parent.attrs.bid as string | undefined) ?? null, offset: $pos.parentOffset };
}

/** The place in a note that was put into the editor anew, or null where it cannot be told. */
export function foundAgain(doc: PMNode, was: RecordAt): number | null {
  if (doc.content.size === was.doc.content.size && doc.textContent === was.doc.textContent) return was.pos;
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (found === null && was.bid && node.attrs.bid === was.bid)
      found = node.inlineContent ? pos + 1 + Math.min(was.offset, node.content.size) : pos;
    return found === null;
  });
  return found;
}

export const RecordPlace = Extension.create({
  name: 'recordPlace',
  addProseMirrorPlugins: () => [
    new Plugin<RecordAt | null>({
      key: recordAtKey,
      state: {
        init: () => null,
        apply: (tr, old) => {
          const ask = tr.getMeta(recordAtKey) as { at: number | null } | undefined;
          if (ask) return ask.at === null ? null : markAt(tr.doc, ask.at);
          if (!old || !tr.docChanged) return old;
          // What is typed there afterwards stands after the recording.
          return markAt(tr.doc, tr.mapping.map(old.pos, -1));
        },
      },
    }),
  ],
});
