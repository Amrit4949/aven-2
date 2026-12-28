/* "Add to Claude's desktop app": the extension file goes into Downloads, never over a file that is there, and is
   opened, so that Claude's app asks the owner and installs it. Aven writes into no other program's settings or
   folders. And the lines an app needs that runs such a server itself. */

import { constants, copyFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { AgentAdded } from '../../shared/agent';
import { PLAIN } from '../../shared/trouble';
import { why } from '../library/trouble';

export const EXTENSION = 'Aven.mcpb';
/** Where the server lies in Aven's folder of them (`resources/ai` in the installed app). */
export const serverIn = (folder: string) => path.join(folder, 'server', 'index.cjs');

/** Copies the file to the first free name: "Aven.mcpb", "Aven (2).mcpb", … */
function copyFree(from: string, folder: string): string {
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? EXTENSION : `Aven (${n}).mcpb`;
    const to = path.join(folder, name);
    try {
      copyFileSync(from, to, constants.COPYFILE_EXCL);
      return name;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST' && n < 100) continue;
      // What was begun and not finished is taken away again; a file that was there is never touched.
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') rmSync(to, { force: true });
      throw e;
    }
  }
}

export async function addExtension(
  folder: string,
  downloads: string,
  open: (file: string) => Promise<string>,
): Promise<AgentAdded> {
  let name: string;
  try {
    name = copyFree(path.join(folder, EXTENSION), downloads);
  } catch (e) {
    return { ok: false, said: `The file could not be put into Downloads: ${PLAIN[why(e)]}.` };
  }
  const wrong = await open(path.join(downloads, name)).catch(() => 'could not be opened');
  return { ok: true, name, opened: !wrong };
}

/** What an app such as Gemini CLI needs in its settings to run the server itself. */
export const otherLines = (folder: string): string =>
  JSON.stringify({ mcpServers: { aven: { command: 'node', args: [serverIn(folder)] } } }, null, 2);
