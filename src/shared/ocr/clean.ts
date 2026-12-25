/* What is kept of the words read in a picture. */

/** Below this the reader is not sure enough of a picture for anything in it to be kept. */
export const SURE = 40;
/** The longest words kept of one picture, also of words typed over them. */
export const MOST_WORDS = 100_000;

/* A bullet is read as one of these signs, alone at the start of its line, at times with a dot or a quote mark after
   it. Only a sign that stands alone is taken away: "०७" is a number and stays, as does every Hindi letter and
   every word. */
const BULLETS = /^(?:(?=\S*[¢*o०«»•◦○●▪■])[¢*o०«»•◦○●▪■.,'"’”]+(?:\s+|$))+/u;

export function cleanWords(text: string, sure: number): string {
  if (!(sure >= SURE)) return '';
  return text
    .normalize('NFC')
    .split('\n')
    .map((line) => line.trim().replace(BULLETS, ''))
    .filter(Boolean)
    .join('\n')
    .slice(0, MOST_WORDS);
}
