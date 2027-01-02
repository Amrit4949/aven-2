/* The words of an old note and of the new one, taken out in two ways that know nothing of each other,
   so that the one can be held against the other letter by letter. */

import type { DocNode } from '../doc/types';

/** Every letter and digit, in order: what a reader of the note would call "the words". */
export const letters = (s: string) => (s.normalize('NFC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('');
export function visible(n: DocNode): string {
  if (n.type === 'text') return n.text ?? '';
  if (n.type === 'picture') return ` ${String(n.attrs?.caption ?? '')} `;
  if (n.type === 'attachment' || n.type === 'recording' || n.type === 'video')
    return ` ${String(n.attrs?.name ?? '')} `;
  if (n.type === 'noteLink')
    return ` ${String(n.attrs?.title ?? '')}${n.attrs?.anchor ? `#${n.attrs.anchor}` : ''}${n.attrs?.label ? `|${n.attrs.label}` : ''} `;
  return (
    (n.content ?? []).map(visible).join(n.type === 'paragraph' || n.type === 'heading' ? '' : '\n') +
    (n.type === 'paragraph' ? '\n' : '')
  );
}
/** The same, taken from the raw old text by removing only the parts of its syntax that hold letters. */
export function rawWords(body: string): string {
  return body
    .split(/^(```[^\n]*\n[\s\S]*?\n```)$/m)
    .map((part, i) => (i % 2 ? part.replace(/^```.*$/gm, '') : strip(part)))
    .join('\n');
}
/** Is every letter of `want` in `got`, in the same order? */
export function holds(got: string, want: string): boolean {
  let k = 0;
  for (const c of got) if (c === want[k]) k += 1;
  return k === want.length;
}
function strip(body: string): string {
  return body
    .replace(/!\[\]\((https?:\/\/(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\/[^)\s]*)\)/gi, ' $1 ')
    .replace(/!\[((?:\\.|[^\]\\])*?)(?:\|\d{1,4}(?:\.\d+)?(?:%|px))?\]\(attachments\/[^)\s]+\)/g, ' $1 ')
    .replace(/(\]\()((?:https?:\/\/|mailto:)[^)\s]*(?:\([^)\s]*\)[^)\s]*)*)\)/g, '](')
    .replace(/==\{(green|blue)\}/g, '==')
    .replace(/\^\^\{sub\}/g, '^^')
    .replace(/^( *> ?)+\[!(note|tip|warning|question)\]/gim, '')
    .replace(/^( *(?:> ?)*)[-*] \[[ xX]\]/gm, '$1')
    .replace(/^( *(?:> ?)*(?:[-*] )?)\d{1,9}\.(?= |$)/gm, '$1');
}

// A line break of a web page stands in some old table cells. In the new note it is a real one.
const noBreaks = (s: string) => s.replace(/<br\s*\/?>/gi, ' ');

/** Whether the note holds the same letters in the same order, no more and no fewer. */
export const sameLetters = (doc: DocNode, want: string): boolean =>
  letters(noBreaks(visible(doc))) === letters(noBreaks(want));
