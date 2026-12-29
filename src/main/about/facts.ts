/* "Copy facts for help": what a stranger may be told about this Aven, to help with a fault. Numbers, versions and
   kinds only. Every line is made here from fixed words and numbers: no title, no word of a note, no tag or notebook
   name, no name or path or address, nothing of the keys, the AI apps or the words of a trouble. The library is only
   read. */

import type { Library } from '../library/library';
import { type Trouble } from './troubles';

export interface FactsNeeds {
  library: Library;
  /** The name Aven is shown by, its version, and what it is made on. */
  name: string;
  version: string;
  made: { electron: string; chrome: string; node: string };
  system: { name: string; version: string; arch: string };
  screens: { width: number; height: number; scale: number }[];
  /** Free bytes on the disk of the library; null where that cannot be told. */
  free: number | null;
  /** How the Drive copy stands, as one of its fixed words, with its numbers. */
  drive: { doing: string; notes: number; toGo: number } | null;
  /** Safety copies: their number and the day of the newest. */
  copies: { count: number; newest: string | null };
  troubles: Trouble[];
}

const DOING = ['off', 'copied', 'writing', 'waiting', 'full', 'other', 'long', 'held', 'newer', 'trouble'];
const DAY = /^\d{4}-\d\d-\d\d$/;
const VERSION = /^[\d.]+$/;
/** A version is digits and points; anything else is told as unknown. */
const version = (v: string) => (VERSION.test(v) ? v : 'unknown');
const n = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0);
const mb = (bytes: unknown) => `${(n(bytes) / 1e6).toFixed(1)} MB`;
const when = (at: number) => new Date(at).toISOString().slice(0, 16).replace('T', ' ');

export function facts(needs: FactsNeeds): string {
  const { db } = needs.library;
  const count = (sql: string) => n((db.prepare(sql).get() as { n: number }).n);
  const shape = n((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  const size = count('SELECT page_count * page_size AS n FROM pragma_page_count(), pragma_page_size()');
  const files = db.prepare('SELECT kind, count(*) AS n, sum(size) AS bytes FROM files GROUP BY kind').all() as {
    kind: string;
    n: number;
    bytes: number;
  }[];
  const of = (kind: string | null) => {
    const rows = files.filter((f) => (kind ? f.kind === kind : !['picture', 'recording', 'document'].includes(f.kind)));
    return `${rows.reduce((a, f) => a + n(f.n), 0)} (${mb(rows.reduce((a, f) => a + n(f.bytes), 0))})`;
  };
  const settings = needs.library.settings();
  const on = (key: string) => (settings[key] as { on?: unknown } | undefined)?.on === true;
  const brought = settings.broughtIn as { notes?: Record<string, unknown>; stopped?: unknown } | undefined;
  const came = brought?.notes ? n(brought.notes.added) + n(brought.notes.renewed) + n(brought.notes.beside) : null;
  const drive = needs.drive;
  const lines = [
    `${needs.name === 'Aven 2' ? 'Aven 2' : 'Aven'}, version ${version(needs.version)}`,
    `Made on Electron ${version(needs.made.electron)}, Chrome ${version(needs.made.chrome)}, Node ${version(needs.made.node)}`,
    `${['Windows', 'Linux', 'Mac'].includes(needs.system.name) ? needs.system.name : 'Other system'} ${version(needs.system.version)}, ${['x64', 'arm64'].includes(needs.system.arch) ? needs.system.arch : 'other'}`,
    ...needs.screens.map((s, i) => `Screen ${i + 1}: ${n(s.width)} x ${n(s.height)} at ${n(s.scale * 100)}%`),
    needs.free === null
      ? 'Free room on the disk: unknown'
      : `Free room on the disk: ${(needs.free / 1e9).toFixed(1)} GB`,
    '',
    `Library: shape ${shape}, ${mb(size)}`,
    `Notes: ${count('SELECT count(*) AS n FROM notes WHERE trashedAt IS NULL')}, in the trash: ${count('SELECT count(*) AS n FROM notes WHERE trashedAt IS NOT NULL')}`,
    `Web pages kept: ${count("SELECT count(*) AS n FROM notes WHERE kind = 'clip' AND trashedAt IS NULL")}`,
    `Notebooks: ${count('SELECT count(*) AS n FROM notebooks WHERE deletedAt IS NULL')}, spaces: ${count('SELECT count(*) AS n FROM spaces WHERE deletedAt IS NULL')}, tags: ${count('SELECT count(*) AS n FROM tags')}`,
    `Tasks: ${count('SELECT count(*) AS n FROM tasks WHERE deletedAt IS NULL AND doneAt IS NULL')} open, ${count('SELECT count(*) AS n FROM tasks WHERE deletedAt IS NULL AND doneAt IS NOT NULL')} done`,
    `Comments: ${count('SELECT count(*) AS n FROM comments')}, saved searches: ${count('SELECT count(*) AS n FROM searches WHERE deletedAt IS NULL')}`,
    `Older texts kept: ${count('SELECT count(*) AS n FROM versions')}`,
    `Pictures: ${of('picture')}, recordings: ${of('recording')}, files: ${of('document')}, other: ${of(null)}`,
    `Pictures waiting to be read: ${count("SELECT count(*) AS n FROM files WHERE kind = 'picture' AND readAt IS NULL")}`,
    came === null
      ? 'From the old Aven: nothing brought in'
      : `From the old Aven: ${came} notes brought in${brought?.stopped ? ', stopped half-way' : ''}`,
    `Safety copies: ${n(needs.copies.count)}, newest: ${needs.copies.newest && DAY.test(needs.copies.newest) ? needs.copies.newest : 'none'}`,
    `Changes by AI apps kept: ${count('SELECT count(*) AS n FROM ai_changes')}`,
    drive && on('drive')
      ? `Drive copy: on, ${DOING.includes(drive.doing) ? drive.doing : 'unknown'}, notes in it: ${n(drive.notes)}, waiting: ${n(drive.toGo)}`
      : 'Drive copy: off',
    `AI helper: ${on('ai') ? 'on' : 'off'}`,
    `Reading words in pictures: ${(settings.pictures as { read?: unknown } | undefined)?.read === false ? 'off' : 'on'}`,
    '',
    'Last troubles (kind and time, UTC):',
    ...(needs.troubles.length ? needs.troubles.slice(-10).map((t) => `  ${when(t.at)} ${t.why}`) : ['  none']),
  ];
  return lines.join('\n');
}
