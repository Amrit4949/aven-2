/* The files that Windows gave Aven on its command line: chosen in "Open with", or dropped onto its sign. Only what is
   there and of a kind that comes in; anything else on that line is not a file of the person's. */

import { statSync } from 'node:fs';
import path from 'node:path';
import { kindOfName } from '../../shared/import/types';

export function givenFiles(argv: string[], cwd: string, own: string[]): string[] {
  const mine = new Set(own.map((o) => path.resolve(o).toLowerCase()));
  return argv.slice(1).flatMap((arg) => {
    if (!arg || arg.startsWith('-')) return [];
    const file = path.resolve(cwd, arg);
    if (mine.has(file.toLowerCase())) return [];
    try {
      const facts = statSync(file);
      return facts.isDirectory() || kindOfName(file) ? [file] : [];
    } catch {
      return [];
    }
  });
}
