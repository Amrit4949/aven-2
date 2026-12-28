/* The name an app is called by in History, comments and Settings, from what it gives at `initialize`: cut to 40
   signs between whole letters, without what cannot be shown. */

import { NAME_MOST } from './agent';

/** Some apps give a name made for programs. Claude's are as Anthropic's page on testing connectors gives them
    ("claude-ai", "Anthropic", sometimes with a suffix, or "claude-code"); any app can give any of them. */
const KNOWN: Record<string, string> = {
  'claude-ai': 'Claude',
  'claude-code': 'Claude Code',
  'gemini-cli-mcp-client': 'Gemini CLI',
};
export const NAMELESS = 'An AI app';

export function appName(given: unknown): string {
  const clean =
    typeof given === 'string'
      ? given
          .slice(0, 1000)
          .toWellFormed()
          // eslint-disable-next-line no-control-regex
          .replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ')
          // Signs nobody sees: they turn the words after them round, or hide that a name is not the one it looks like.
          // The two joiners stay, which Hindi words need.
          .replace(/(?![\u200c\u200d])\p{Cf}|[\u115f\u1160\u3164\uffa0\u2800]/gu, '')
          .trim()
      : '';
  const name = Object.hasOwn(KNOWN, clean)
    ? KNOWN[clean]!
    : /^Anthropic(?![\p{L}\p{N}])/u.test(clean)
      ? 'Claude'
      : clean;
  let out = '';
  let signs = 0;
  for (const { segment } of new Intl.Segmenter().segment(name)) {
    signs += [...segment].length;
    if (signs > NAME_MOST) break;
    out += segment;
  }
  return out.trim() || NAMELESS;
}
