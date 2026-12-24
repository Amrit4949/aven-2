/* A library in a scratch folder, and old records brought into it: what the tests of phase 02 share. */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { Library } from '../../src/main/library/library';
import { bringIn } from '../../src/main/old/bring';
import type { OldLibrary } from '../../src/main/old/types';
import type { DocNode } from '../../src/shared/doc/types';
import { packPoints } from '../../src/shared/ink/points';
import { oldLibrary, type Shape } from './old';

export let dir: string;
export let lib: Library;
let t: number;
/** Another library, in a folder of its own. */
export const openAt = (name: string) => {
  lib?.close();
  lib = new Library(path.join(dir, name), { now: () => (t += 1) });
};
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'old-'));
  t = Date.parse('2026-12-24T09:00:00');
  lib = new Library(path.join(dir, 'Library'), { now: () => (t += 1) });
});
afterEach(() => {
  lib.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const LEAVE = { empty: true, samples: true };
export const run = (old: OldLibrary, more: Partial<Parameters<typeof bringIn>[2]> = {}) =>
  bringIn(lib, old, { from: 'here', leave: LEAVE, stop: () => false, tell: () => undefined, ...more });
export const bring = (shape: Shape, more = {}) => run(oldLibrary(shape), more);

/** Everything in the library but the report, without the moments at which this program did its work. */
export function everything(): string {
  const tables = [
    'notes',
    'notebooks',
    'spaces',
    'tags',
    'note_tags',
    'links',
    'tasks',
    'comments',
    'searches',
    'files',
  ];
  const all = [...tables, 'note_files', 'versions', 'legacy', 'settings', 'find'].map((table) => {
    const rows = lib.db.prepare(`SELECT * FROM ${table}`).all();
    return [table, rows.filter((r) => r.key !== 'broughtIn')];
  });
  return JSON.stringify(all, (_k, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v));
}
export const nodes = (doc: DocNode, type: string): DocNode[] => [
  ...(doc.type === type ? [doc] : []),
  ...(doc.content ?? []).flatMap((n) => nodes(n, type)),
];
export const legacy = (kind: string, oldId: string) =>
  lib.oldRows(kind, oldId).map((r) => JSON.parse(r.record) as unknown);
export const backups = () => readdirSync(path.join(dir, 'Library', 'backups'));
export const stroke = {
  tool: 'pen',
  colour: 'blue',
  size: 2,
  pts: packPoints(
    [
      { x: 10, y: 20, p: 0.5 },
      { x: 60, y: 40, p: 0.5 },
    ],
    10,
  ),
};
