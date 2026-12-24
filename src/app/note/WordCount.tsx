/* "1,240 words" at the foot of a note, or "132 of 1,240 words" while words are chosen. Counted a moment after the
   last key, not at each one. */

import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { useEffect, useState } from 'react';
import { countWords } from '../../shared/doc/read';

const WAIT = 300;
/** A link and the words under a picture are read as the list and History read them. */
const leaf = (node: PMNode): string =>
  node.type.name === 'noteLink'
    ? ` ${String(node.attrs.label ?? node.attrs.title ?? '')} `
    : ` ${String(node.attrs.caption ?? node.attrs.name ?? '')} `;
const wordsIn = (doc: PMNode, from: number, to: number) => countWords(doc.textBetween(from, to, '\n', leaf));

export function WordCount({ editor, noteId }: { editor: Editor; noteId: string }) {
  const [count, setCount] = useState<{ all: number; chosen: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The note is counted anew only when its words have changed, not when only the caret has moved.
    let counted: { doc: PMNode; all: number } | null = null;
    const now = () => {
      const { doc, selection } = editor.state;
      if (counted?.doc !== doc) counted = { doc, all: wordsIn(doc, 0, doc.content.size) };
      setCount({ all: counted.all, chosen: selection.empty ? 0 : wordsIn(doc, selection.from, selection.to) });
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(now, WAIT);
    };
    now();
    editor.on('transaction', soon);
    return () => {
      clearTimeout(timer);
      editor.off('transaction', soon);
    };
  }, [editor, noteId]);
  if (!count) return null;
  const n = (x: number) => x.toLocaleString('en-IN');
  const words = count.all === 1 ? 'word' : 'words';
  return (
    <span className="word-count tnum">
      {count.chosen ? `${n(count.chosen)} of ${n(count.all)} ${words}` : `${n(count.all)} ${words}`}
    </span>
  );
}
