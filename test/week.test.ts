/* docs/week.md is followed by the owner alone. What it says of the report must hold for every library, and the buttons
   and lines it names must be there under just these names. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { textDoc } from '../src/shared/doc/types';
import { reportText, type BroughtIn } from '../src/shared/old';
import { id, oldNote, START, type Shape } from './fixtures/old';
import { bring, lib } from './fixtures/oldRun';

const week = readFileSync('docs/week.md', 'utf8');

/** Each number of a line of the copied report, by its name. */
const line = (r: BroughtIn, begins: string) => {
  const found = reportText(r)
    .split('\n')
    .find((l) => l.startsWith(begins))!;
  return Object.fromEntries([...found.matchAll(/(\w+) (\d+)/g)].map((m) => [m[1]!, Number(m[2])]));
};
/** What the owner is to hold against each other. */
const sums = (r: BroughtIn) => {
  const { notes, inTrash } = line(r, 'in the old library:');
  const came = line(r, 'notes:');
  const sum = came.added! + came.renewed! + came.beside! + came.here! + came.empty!;
  const all = lib.list().total + lib.list({ trashed: true }).total;
  return { notes, inTrash, sum, differ: came.differ, failed: came.failed, least: notes! - came.empty!, all };
};
const old = (later = 0): Shape => ({
  notes: [
    oldNote(1, { title: 'A', body: 'words', updatedAt: START + later }),
    oldNote(2, { title: 'B', body: 'words', updatedAt: START + later }),
    oldNote(3),
    oldNote(4, { deleted: true, title: 'In its trash', body: 'x' }),
    oldNote(5, { deleted: true }),
    oldNote('n-welcome', { title: 'Welcome', body: 'made by the old app' }),
    oldNote(6, { title: 'Twice', body: 'the same words' }),
    oldNote(7, { title: 'Twice', body: 'the same words' }),
  ],
});
const change = (shape: Shape, n: number, more: object): Shape => ({
  ...shape,
  notes: shape.notes!.map((x) => (x.id === id(n) ? { ...x, ...more } : x)),
});

describe('the sums of the report', () => {
  it('fit when all is well: with notes in the old trash, empty ones, samples, and two that are alike', async () => {
    expect(sums(await bring(old()))).toEqual({ notes: 8, inTrash: 2, sum: 8, differ: 0, failed: 0, least: 6, all: 6 });
  });
  it('fit again after a week in both', async () => {
    await bring(old());
    lib.createNote({ title: 'Written here' });
    lib.saveNote(id(1), { doc: textDoc('mine') }, 1);
    lib.trash([id(6)]);
    let shape = change(old(), 1, { body: 'theirs', updatedAt: START + 9000 });
    shape = change(shape, 2, { body: 'newer', updatedAt: START + 9000 });
    shape = change(shape, 3, { body: 'no longer empty', updatedAt: START + 9000 });
    shape = change(shape, 7, { deleted: true, updatedAt: START + 9000 });
    const s = sums(await bring(shape));
    expect(s).toMatchObject({ notes: 8, sum: 8, differ: 0, failed: 0, least: 7 });
    expect(s.all).toBe(7 + 2); // one written here, and one that stands twice
  });
  it('after a run that was stopped they fit at the latest the next time', async () => {
    let asked = 0;
    const half = await bring(old(), { stop: () => (asked += 1) >= 3 });
    expect(half.stopped).toBe(true);
    await bring(change(old(), 1, { body: 'newer', updatedAt: START + 9000 }));
    const s = sums(await bring(change(old(), 1, { body: 'newer', updatedAt: START + 9000 })));
    expect(s).toMatchObject({ notes: 8, sum: 8, differ: 0, failed: 0 });
    expect(s.all).toBeGreaterThanOrEqual(s.least);
  });
});

describe('the names in the list', () => {
  const words = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => readFileSync(path.join('src', f), 'utf8'))
    .join('\n');
  const plain = (s: string) => s.replace(/[’‘]/g, "'").replace(/\\'/g, "'").replace(/[“”]/g, '"');
  const NAMES =
    `The old Aven|Bring in|Bring in again|Bring them in|Copy report|Leave out the old sample notes|Worth a look|Drive copy|Keep a copy in Drive|Make it there|Everything is copied.|About|Copy facts for help|Where your library is|On this computer|Restore|Save as PDF|Pause|Save as…|At the end|Duplicate|Turn answer tables into hidden answers|Export as Markdown|Export everything|(not finished)|Bring in a folder|Bring in files|Bring in a web page|Show|Keep|Add to Claude's desktop app|What AI apps did|Undo|Go online|Copy address|Show its code|Let it in|Waiting to be let in|Only read|Disconnect|Go offline|Quit|Your library file is damaged|Use this copy|Aven cannot open its library just now|Try again|See copies`.split(
      '|',
    );
  it.each(NAMES)('%s', (name) => {
    expect(plain(week)).toContain(name);
    expect(plain(words)).toContain(name);
  });
  it('the lines of the report', async () => {
    const report = reportText(await bring(old()));
    const begins = [...week.matchAll(/^\| "([a-z ]+): /gm)].map((m) => m[1]!);
    expect(begins).toHaveLength(6);
    for (const b of begins) expect(report).toMatch(new RegExp(`^${b}: `, 'm'));
    expect(report).toContain('stopped: no');
    expect(report).toContain('the old library is as it was: yes');
    for (const n of ['differ 0', 'failed 0', 'differs 0', 'unread 0']) expect(report).toContain(n);
  });
});
