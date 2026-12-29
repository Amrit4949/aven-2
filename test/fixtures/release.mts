/* npx tsx test/fixtures/release.mts: writes test/fixtures/library-<version>.sql, a library made by this Aven from
   made-up notes, as SQL text. Run once for a release; the file is never made anew or edited after that, so that a later
   Aven can be tried on the library the first one really made (test/release.test.ts). */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Library } from '../../src/main/library/library';
import { textDoc } from '../../src/shared/doc/types';
import { fill } from './study';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'release-'));
const made = Date.parse('2026-12-29T06:00:00Z');
let now = made;
const library = new Library(path.join(dir, 'Library'), { now: () => now });
fill(library, made);
const clip = library.createNote({ title: 'The Finance Commission', kind: 'clip', source: 'https://example.org/finance', doc: textDoc('Article 280 sets up a Finance Commission every five years.') }); // prettier-ignore
library.addTask('Revise Article 280', '2027-01-04', clip.id);
library.saveComment(clip.id, { text: 'Also the State Finance Commissions.', quote: 'Article 280' });
library.saveSearch({ name: 'Polity this week', query: 'tag:polity updated:week' });
library.addFile(new TextEncoder().encode('%PDF-1.4 made up'), { kind: 'document', name: 'Syllabus.pdf', mime: 'application/pdf' }); // prettier-ignore
const pad = library.createNote({ title: 'हिंदी का पाठ', doc: textDoc('अनुच्छेद 280: वित्त आयोग।'), pinnedAt: made });
now += 3_600_000; // long enough for the older text to be kept
library.saveNote(pad.id, { doc: textDoc('अनुच्छेद 280: वित्त आयोग। हर पाँच साल में।') }, pad.rev);
library.trash([library.createNote({ title: 'An old list', doc: textDoc('Put in the trash.') }).id]);
library.close();

const db = new DatabaseSync(path.join(dir, 'Library', 'library.db'), { readOnly: true });
const value = (v: unknown): string => {
  if (v === null) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (v instanceof Uint8Array) return `X'${Buffer.from(v).toString('hex')}'`;
  return `'${String(v).replaceAll("'", "''")}'`;
};
const items = db
  .prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'find\\_%' ESCAPE '\\'")
  .all() as { type: string; name: string; sql: string }[];
const tables = items.filter((s) => s.type === 'table');
const out = [
  `-- A library made by Aven ${version}, from made-up notes (test/fixtures/release.mts). Never edited.`,
  'PRAGMA foreign_keys = OFF;',
  ...tables.map((t) => `${t.sql};`),
  ...tables.flatMap((t) => {
    const rows = db.prepare(`SELECT ${t.name === 'find' ? 'rowid, ' : ''}* FROM ${t.name}`).all() as Record<string, unknown>[]; // prettier-ignore
    return rows.map((r) => `INSERT INTO ${t.name} (${Object.keys(r).join(', ')}) VALUES (${Object.values(r).map(value).join(', ')});`); // prettier-ignore
  }),
  ...items.filter((s) => s.type !== 'table').map((s) => `${s.sql};`),
  `PRAGMA user_version = ${(db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version};`,
];
db.close();
rmSync(dir, { recursive: true, force: true });
const file = path.join('test', 'fixtures', `library-${version}.sql`);
writeFileSync(file, `${out.join('\n')}\n`, { flag: 'wx' }); // never over one that is there
process.stdout.write(`${file}: ${out.length} statements\n`);
