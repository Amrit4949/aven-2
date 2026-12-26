/* The words of a note between the signs of Markdown and HTML: what has to be written in another way so that a reader
   takes it for a letter and not for a sign. As little as can be, because the file is also read as it stands. */

const LETTER = /[\p{L}\p{M}\p{N}]/u;
export const startsWithLetter = (s: string): boolean => LETTER.test(String.fromCodePoint(s.codePointAt(0) ?? 32));
export const endsWithLetter = (s: string): boolean => LETTER.test(Array.from(s.slice(-2)).at(-1) ?? ' ');

export const html = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "[Prelims 2019]" stays as it is. Brackets that could be a link, a tick or a footnote do not. */
function brackets(text: string, inLink: boolean): string {
  if (!/[[\]]/.test(text)) return text;
  let out = '';
  let from = 0;
  for (const m of text.matchAll(/\[([^[\]\n]*)\]/g)) {
    const [before, after] = [text[m.index - 1] ?? '', text[m.index + m[0].length] ?? ''];
    const plain =
      !inLink &&
      after !== '' &&
      !'([:{'.includes(after) &&
      before !== '!' &&
      before !== ']' &&
      !/^(\^|[ xX]?$)/.test(m[1]!);
    if (!plain) continue;
    out += text.slice(from, m.index).replace(/[[\]]/g, '\\$&') + m[0];
    from = m.index + m[0].length;
  }
  return out + text.slice(from).replace(/[[\]]/g, '\\$&');
}

/** `inLink`: the words stand between the brackets of a link. */
export function markdown(text: string, inLink = false): string {
  if (inLink || !text.includes('://')) return safe(text, inLink);
  // An address in plain words: "<…>" says where it ends, and nothing in it is read as a sign.
  return text
    .split(ADDRESS)
    .map((part, i) => {
      if (i % 2 === 0) return safe(part, false);
      // "&lt;" in an address is read in one way by some and in another by others: it ends before that.
      const end = part.search(ENTITY);
      return end < 0 ? `<${part}>` : `<${part.slice(0, end)}>${safe(part.slice(end), false)}`;
    })
    .join('');
}
const ADDRESS = /(https?:\/\/[^\s<>"`\\]*[^\s<>"`\\.,;:!?)\]}'*])/;
const ENTITY = /&(?=#?[\dA-Za-z]+;)/g;

function safe(text: string, inLink: boolean): string {
  return brackets(
    text
      .replace(/[\\`*~]/g, '\\$&')
      .replace(/={2,}/g, (run) => run.replace(/=/g, '\\='))
      .replace(ENTITY, '\\&')
      // "a < b" stays; what could begin a tag does not.
      .replace(/<(?=[\p{L}/!?])/gu, '&lt;')
      // Between two letters it is no sign: snake_case and most addresses stay as they are.
      .replace(/_/g, (sign, at: number, all: string) => {
        const alone = at > 0 && at < all.length - 1 && endsWithLetter(all.slice(Math.max(0, at - 2), at)) && startsWithLetter(all.slice(at + 1, at + 3)); // prettier-ignore
        return alone ? sign : '\\_';
      }),
    inLink,
  );
}

/** What would start a heading, a list, a quote, a rule or a table at the beginning of a line. */
export function lineStart(line: string): string {
  const pad = /^[ \t]*/.exec(line)![0];
  const rest = line.slice(pad.length);
  const safe = rest
    .replace(/^(?=#{1,6}(\s|$)|>|[-+](\s|$)|\|)/, '\\')
    .replace(/^(\d{1,9})(?=[.)](\s|$))/, '$1\\')
    .replace(/^(?=[-=:|][-=:|\s]*$)/, '\\');
  // Four spaces would make it code. These are spaces for the eye only.
  return '\u00a0'.repeat(pad.replace(/\t/g, '    ').length) + safe;
}

/** A place in the copy as an address: spaces and Hindi stay readable, which "<…>" allows. */
export const placeOf = (path: string): string =>
  path.replace(/[%#?&<>\n|]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
/** An address of the web, without the signs that would end it early. */
export const addressOf = (href: string): string =>
  href.replace(/[\s<>()|\\"`]/g, (c) => encodeURIComponent(c).replace(/[()]/g, (p) => (p === '(' ? '%28' : '%29')));
