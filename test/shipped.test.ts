import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

/* The PDF reader of the tests (MuPDF) stays with the tests: nothing of the app imports it, it is no dependency of
   the app, and the installer takes no `node_modules`. */
test('the PDF reader of the tests is not shipped', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  const importing = files.filter((f) => /from 'mupdf|import\('mupdf/.test(readFileSync(path.join('src', f), 'utf8')));
  expect(importing).toEqual([]);
  const made = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies?: object };
  expect(made.dependencies ?? {}).not.toHaveProperty('mupdf');
  expect(readFileSync('scripts/installer.cjs', 'utf8')).toContain("'!node_modules/**'");
});
