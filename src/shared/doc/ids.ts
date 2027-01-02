/** The blocks that carry an id: a link can point at them and a merge can match them. */
export const WITH_ID = [
  'paragraph',
  'heading',
  'table',
  'codeBlock',
  'callout',
  'blockquote',
  'details',
  'drawing',
  'contents',
];

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
export const shortId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => ALPHABET[n % 36]).join('');
