/* Windows takes `Comments.tsx` and `comments.ts` for names of one module: an import of either can find the other,
   and the build fails there although it is good on Linux. */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the names of the modules', () => {
  it('differ by more than their capitals and endings, in every folder', () => {
    const root = path.resolve(__dirname, '..');
    const clashes: string[] = [];
    for (const top of ['src', 'test', 'mockups']) {
      const seen = new Map<string, string>();
      for (const file of readdirSync(path.join(root, top), { recursive: true, encoding: 'utf8' })) {
        const module = /^(.*)\.(ts|tsx|mts|cts|js|mjs|cjs)$/.exec(file)?.[1]?.toLowerCase();
        if (module === undefined) continue;
        const other = seen.get(module);
        if (other) clashes.push(`${top}: ${other} and ${file}`);
        seen.set(module, file);
      }
    }
    expect(clashes).toEqual([]);
  });
});
