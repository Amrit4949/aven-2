/* Runs only when REAL_NOTES names a folder of old .md notes on this computer. It shows
   counts, never words, so its output can be read by anyone. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readBody } from '../src/shared/legacy/markdown';
import { readNoteFile } from '../src/shared/legacy/noteFile';
import { letters, rawWords, visible } from '../src/shared/legacy/check';

const dir = process.env.REAL_NOTES ?? '';
const files = dir && existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.md')) : [];

describe.skipIf(!files.length)('real notes keep every word', () => {
  for (const [i, f] of files.entries()) {
    it(`note ${i + 1}`, () => {
      const file = readNoteFile(readFileSync(`${dir}/${f}`, 'utf8'));
      const got = letters(visible(readBody(file.body)));
      const want = letters(rawWords(file.body));
      expect({ letters: got.length, same: got === want, length: file.lengthMatches !== false }).toEqual({
        letters: want.length,
        same: true,
        length: true,
      });
    });
  }
  it('there is at least one', () => expect(files.length).toBeGreaterThan(0));
});
