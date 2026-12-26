/* What a press of the box would send, and the line at its foot that says so. Both are made in one place from the
   note as it stands, so that the line can never name less than what goes. */

import type { Editor } from '@tiptap/core';
import { askedKey, type Asked } from '../../editor/plugins/askedRange';
import { answersKey } from '../../editor/plugins/hiddenAnswer';
import { readable, toMarkdown } from '../../shared/ai/send';
import { countWords, readFacts } from '../../shared/doc/read';
import type { DocNode } from '../../shared/doc/types';
import type { Box } from '../state/helper';

export interface Sent {
  title?: string;
  text?: string;
  picture?: string;
  /** "the 84 chosen words", "this whole note, 1,240 words, and its title", "this picture". */
  line: string;
  /** Nothing is there to send. */
  empty: boolean;
}

const number = (n: number) => n.toLocaleString('en-IN');
const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;

/** The part of the note between two places. Words of one line only are words, with no heading or bullet. */
export function partOf(editor: Editor, { from, to }: Asked): DocNode {
  const { doc } = editor.state;
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  if ($from.sameParent($to) && $from.parent.isTextblock) {
    const content = $from.parent.cut($from.parentOffset, $to.parentOffset).toJSON() as DocNode;
    return { type: 'doc', content: [{ type: 'paragraph', ...(content.content ? { content: content.content } : {}) }] };
  }
  return doc.cut(from, to).toJSON() as DocNode;
}

export function sentOf(editor: Editor, box: Box, title: string): Sent {
  if (box.about === 'picture') {
    // Where it stands now: words may have been written before it since the box opened.
    const at = askedKey.getState(editor.state)?.from;
    const node = at === undefined ? null : editor.state.doc.nodeAt(at);
    if (node?.attrs.id !== box.picture!.id) return { line: 'nothing: the picture is gone', empty: true };
    const marked = Array.isArray(node.attrs.ink) && node.attrs.ink.length > 0;
    return {
      picture: box.picture!.id,
      line: `this picture${marked ? ', without the pen marks on it' : ''}`,
      empty: false,
    };
  }
  const range = box.about === 'words' ? askedKey.getState(editor.state) : null;
  if (box.about === 'words' && !range) return { line: 'nothing: the chosen words are gone', empty: true };
  const part = range ? partOf(editor, range) : (editor.getJSON() as DocNode);
  const open = answersKey.getState(editor.state)?.open;
  // Of the whole note no hidden part goes; of chosen words the parts that are open and seen.
  const { doc, hidden } = readable(part, (bid) => !range || (Boolean(bid) && !open?.has(bid)));
  const text = toMarkdown(doc);
  const words = countWords(readFacts(doc).text);
  const left = hidden ? `, without ${range ? '' : 'its '}${count(hidden, 'hidden answer', 'hidden answers')}` : '';
  if (range) return { text, line: `the ${count(words, 'chosen word', 'chosen words')}${left}`, empty: !text.trim() };
  const named = title.trim();
  return {
    text,
    ...(named ? { title: named } : {}),
    line: `this whole note, ${count(words, 'word', 'words')}${named ? ', and its title' : ''}${left}`,
    empty: !text.trim(),
  };
}
