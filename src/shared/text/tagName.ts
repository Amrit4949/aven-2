/** A tag as it is kept: no "#" in front, no empty parts, no space at the ends of a part. */
export const tagName = (typed: string): string =>
  typed
    .trim()
    .replace(/^#+/, '')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean)
    .join('/');
