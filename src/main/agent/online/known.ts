/* What Aven knows of the apps the owner most likely adds, so that a stranger's app cannot pass for one of them: a name
   costs nothing, but the address the owner is sent back to is where the yes really goes.

   Claude's address is from its maker's own page (claude.com/docs/connectors/building/authentication, read in December
   2026). Gemini's is only told by people who used it: a site of Google's, with an ending of its own for each person, which
   Gemini shows under "Additional settings". So for Gemini Aven asks the owner to compare, and vouches for nothing. */

import type { AddressSays } from '../../../shared/agent';
import { loopback, redirectOf } from './redirect';

/** Letters that look like others: a name written with them is read as the owner would read it. */
const LIKE: Record<string, string> = {
  а: 'a', α: 'a', с: 'c', ϲ: 'c', ԁ: 'd', е: 'e', ε: 'e', є: 'e', ɡ: 'g', һ: 'h', і: 'l', ι: 'l', ı: 'l', ӏ: 'l',
  м: 'm', п: 'n', ո: 'n', η: 'n', о: 'o', ο: 'o', օ: 'o', р: 'p', ρ: 'p', т: 't', τ: 't', υ: 'u', ս: 'u', и: 'u',
  i: 'l', '1': 'l', '|': 'l', '!': 'l', '0': 'o', '3': 'e', '4': 'a', '@': 'a', '6': 'g', '9': 'g',
}; // prettier-ignore

/** A name or an address as the eye takes it: no marks, no signs between, look-alikes as what they look like. */
export const asSeen = (text: string): string =>
  [
    ...text
      .normalize('NFKD')
      .toLowerCase()
      .replace(/\p{M}|\p{Cf}/gu, ''),
  ]
    .map((c) => LIKE[c] ?? c)
    .join('')
    .replace(/[^\p{L}\p{N}]/gu, '');

const MAKERS: { app: 'Claude' | 'Gemini'; words: string[]; fits: (address: string) => boolean }[] = [
  {
    app: 'Claude',
    words: ['claude', 'anthropic'].map(asSeen),
    fits: (address) => address === 'https://claude.ai/api/mcp/auth_callback',
  },
  {
    app: 'Gemini',
    words: ['gemini', 'google'].map(asSeen),
    fits: (address) => address.startsWith('https://oauth-redirect.googleusercontent.com/r/'),
  },
];

/** What Aven says of the address an app of this name would send the owner back to. The address counts for its site too:
    "claude.ai.elsewhere.example" wants to be taken for Claude's. */
export function addressSays(name: string, address: string): AddressSays {
  const url = redirectOf(address);
  if (!url) return { kind: 'foreign', app: null };
  if (loopback(url)) return { kind: 'here', app: null };
  const seen = [asSeen(name), asSeen(url.hostname)];
  const by = MAKERS.find((m) => m.words.some((w) => seen.some((s) => s.includes(w))));
  if (!by) return { kind: 'unknown', app: null };
  // Named as one, but going to the other's address: neither is to be believed.
  const named = MAKERS.find((m) => m.words.some((w) => seen[0]!.includes(w))) ?? by;
  if (!named.fits(address)) return { kind: 'foreign', app: named.app };
  return { kind: named.app === 'Claude' ? 'own' : 'compare', app: named.app };
}

/** Sites the servers of those apps may name as their `Origin`, themselves or a part of them. */
const SITES = ['claude.ai', 'claude.com', 'anthropic.com', 'google.com', 'googleusercontent.com', 'googleapis.com'];

export function isAppSite(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin || url.protocol !== 'https:' || url.port) return false;
  return SITES.some((s) => url.hostname === s || url.hostname.endsWith(`.${s}`));
}
