/* Where an app may have the owner sent back: an https address, or one of this computer (as apps that run here do). No
   other kind of address, so that nothing but a web page or the app's own small server ever gets the code. */

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export const loopback = (url: URL) => LOOPBACK.has(url.hostname);

/** The address if it may be sent back to, else null. */
export function redirectOf(given: unknown): URL | null {
  if (typeof given !== 'string' || given.length > 1000 || !/^[\x21-\x7e]+$/.test(given)) return null;
  let url: URL;
  try {
    url = new URL(given);
  } catch {
    return null;
  }
  if (url.hash || url.username || url.password || given.includes('#')) return null;
  if (url.protocol === 'https:') return url;
  return url.protocol === 'http:' && loopback(url) ? url : null;
}

/** Whether `asked` is one of the addresses an app registered. For an app on this computer any port goes: it cannot know
    before which one it will get (RFC 8252, 7.3). Everything else must be the same to the letter. */
export function redirectMatches(asked: string, registered: string[]): boolean {
  if (registered.includes(asked)) return true;
  const a = redirectOf(asked);
  if (!a || a.protocol !== 'http:') return false;
  return registered.some((r) => {
    const b = redirectOf(r);
    return b !== null && loopback(b) && b.protocol === 'http:' && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search; // prettier-ignore
  });
}
