/* What the tip over a web address says, and which addresses may go out at all: the same three the window lets
   out (window.ts). */

export const opens = (href: string): boolean => /^(https?:|mailto:)/i.test(href);

/** The longest address a tip shows whole; of a longer one the head and the tail are kept. */
const LONGEST = 60;
const HEAD = 38;
const TAIL = 18;

const signs = new Intl.Segmenter();

function shortened(text: string): string {
  const all = Array.from(signs.segment(text), (s) => s.segment);
  return all.length <= LONGEST ? text : `${all.slice(0, HEAD).join('')}…${all.slice(-TAIL).join('')}`;
}

export function webTip(href: string): string {
  if (!opens(href)) return 'This address cannot be opened';
  const mail = /^mailto:([^?]*)/i.exec(href);
  if (mail) return `Write a mail to ${shortened(mail[1]!)}`;
  const where = href.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return `Open ${shortened(where)} in the browser`;
}
