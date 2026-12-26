/* What a reader of Markdown shows of a file, read by a parser that knows nothing of Aven (the one inside prettier). */

import * as plugin from 'prettier/plugins/markdown';

interface Part {
  type: string;
  value?: string;
  alt?: string | null;
  url?: string;
  children?: Part[];
}
const parser = (plugin as unknown as { parsers: { markdown: { parse: (text: string, options: object) => Part } } })
  .parsers.markdown;
export const tree = (md: string): Part => parser.parse(md, {});

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' };
/** The words of a piece of HTML, as a browser shows them. */
const bare = (html: string): string =>
  html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<img [^>]*?alt="([^"]*)"[^>]*>/g, ' $1 ')
    .replace(/<sup>\[\d+\]<\/sup>/g, '')
    .replace(/<\/?[a-z][^>]*>/g, ' ')
    .replace(/&(#10|amp|lt|gt|quot);/g, (_all, name: string) => NAMED[name] ?? ' ');

export function shown(part: Part): string {
  if (part.type === 'html') return bare(part.value ?? '');
  if (part.type === 'image') return ` ${part.alt ?? ''} `;
  if (part.value !== undefined) return part.value;
  return (part.children ?? []).map(shown).join(part.type === 'paragraph' || part.type === 'heading' ? '' : '\n');
}
export function all(part: Part, type: string): Part[] {
  return [...(part.type === type ? [part] : []), ...(part.children ?? []).flatMap((c) => all(c, type))];
}
