/* Aven is killed at every single write of the Drive copy, before it, in the middle of it and right after it, and
   started again. At no moment is there half a file under a real name, and afterwards everything is as if nothing had
   happened. */

import { appendFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { doc, filesIn, killedAt, Kit, para, rowsOf, spent } from './fixtures/copyKit';

/* This file takes about 5 s on Linux and a minute or more on GitHub's Windows: where that goes is written into the
   report of a Windows run. */
afterAll(() => {
  if (!process.env.GITHUB_ACTIONS || !existsSync('look')) return;
  const lines = [...spent].sort((a, b) => b[1].ms - a[1].ms);
  const said = lines.map(([name, { times, ms }]) => `${name}: ${times} times, ${Math.round(ms)} ms, ${(ms / times).toFixed(1)} ms each`); // prettier-ignore
  appendFileSync('look/driveKilled.txt', `${said.join('\n')}\n`);
});

const drawing = (n: number) => ({ type: 'drawing', attrs: { height: 300 + n, ink: [] } });
const change = (kit: Kit, id: string, to: object) => kit.lib.saveNote(id, to, kit.lib.readNote(id).rev);
const trashOf = (kit: Kit) => [...filesIn(path.join(kit.root, '_aven', 'trash'))].map(([p, h]) => `${p} ${h}`).sort();

/** A first copy of a small library. */
function first(): Kit {
  const kit = new Kit();
  const book = kit.lib.saveNotebook({ id: 'polity', name: 'Polity' }).id;
  const file = kit.lib.addFile(Uint8Array.of(1, 2, 3, 4, 5, 6), { kind: 'picture', mime: 'image/png' }).id;
  const picture = { type: 'picture', attrs: { id: file, caption: 'x' } };
  const link = { type: 'noteLink', attrs: { id: 'c', title: 'C' } };
  const add = (id: string, title: string, ...content: Parameters<typeof doc>) =>
    kit.lib.createNote({ id, title, notebookId: book, doc: doc(...content) });
  add('a', 'राष्ट्रपति', 'the first words', para('', picture), drawing(1), drawing(2));
  add('b', 'B', para('to ', link));
  add('c', 'C', 'more words');
  add('d', 'D', 'and more');
  return kit;
}
/** Then nearly all that can happen to it at once. */
function second(kit: Kit): void {
  kit.write('Polity/D.md', 'changed by someone else');
  kit.write('Polity/C.md', 'changed too, before the note was renamed');
  change(kit, 'a', { doc: doc('other words', drawing(1)) });
  change(kit, 'c', { title: 'c' });
  change(kit, 'd', { doc: doc('new') });
  kit.lib.trash(['b']);
  kit.lib.createNote({ id: 'e', title: 'D', notebookId: 'polity', doc: doc('a second D') });
  kit.lib.saveNotebook({ id: 'polity', name: 'Constitution' });
}

for (const [name, prepare] of [
  ['a first copy', () => Promise.resolve()],
  [
    'a later one',
    async (kit: Kit) => {
      await kit.copy();
      second(kit);
    },
  ],
] as const)
  describe(name, () => {
    let base: Kit;
    let whole: Kit;
    let writes = 0;
    /** Every file there may be, whole. */
    let right: Set<string>;
    beforeAll(async () => {
      base = first();
      await base.start();
      await prepare(base);
      whole = base.twin();
      const { disk, count, hashes } = killedAt(Infinity, 'before');
      expect(await whole.copy({ disk })).toMatchObject({ doing: 'copied' });
      expect(whole.failures).toEqual([]);
      writes = count();
      right = new Set([...hashes, ...filesIn(base.root).values()]);
    });
    afterAll(() => {
      base.close();
      whole.close();
    });

    // In four parts, so that they do not take long one by one.
    for (const part of [0, 1, 2, 3])
      it(`killed at each write, ${part + 1} of 4`, async () => {
        expect(writes).toBeGreaterThan(30);
        for (let n = 1 + part; n <= writes; n += 4)
          for (const when of ['before', 'after'] as const) {
            const kit = base.twin();
            const told = `${when} write ${n} of ${writes}`;
            try {
              const rows = rowsOf(kit.lib);
              await kit.copy(killedAt(n, when));
              for (const [p, hash] of filesIn(kit.root))
                if (p === '_aven/about.json') JSON.parse(kit.read(p));
                else if (!p.endsWith('.part-aven') && !right.has(hash)) expect.fail(`${told}: ${p} is not whole`);
              kit.restart();
              expect(await kit.copy(), told).toMatchObject({ doing: 'copied' });
              expect(kit.files(), told).toEqual(whole.files());
              expect(trashOf(kit), told).toEqual(trashOf(whole));
              expect(kit.lib.outbox(), told).toEqual([]);
              expect(kit.lib.allCopied('going', 'old', 'old-folder'), told).toEqual([]);
              expect(kit.lib.allCopied('theirs').length, told).toBeLessThanOrEqual(
                whole.lib.allCopied('theirs').length,
              );
              expect(rowsOf(kit.lib), told).toBe(rows);
              expect((await kit.copy()).wrote, told).toBe(0);
              expect(kit.oldFolderIsSame()).toBe(true);
              expect(
                kit.failures.filter((e) => (e as Error).constructor.name !== 'Killed'),
                told,
              ).toEqual([]);
            } finally {
              kit.close();
            }
          }
      }, 60_000);
  });
