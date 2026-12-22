/* Safety copies: one whole, checked copy of the database for each day Aven is used. */

import { existsSync, readdirSync, renameSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

/** The day as this computer's clock shows it: 2026-12-22. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
export const copyName = (at: number) => `library-${dayOf(at)}.db`;

/** Makes today's copy. It counts only after it has been opened and checked. Returns its path. */
export async function makeCopy(db: DatabaseSync, folder: string, at: number): Promise<string> {
  const target = path.join(folder, copyName(at));
  const part = `${target}.part`;
  if (existsSync(part)) unlinkSync(part);
  await backup(db, part);
  const copy = new DatabaseSync(part, { readOnly: true });
  const good = (copy.prepare('PRAGMA quick_check').get() as { quick_check: string }).quick_check === 'ok';
  copy.close();
  if (!good) throw new Error('The safety copy could not be checked');
  renameSync(part, target);
  const names = readdirSync(folder).filter((n) => /^library-\d{4}-\d\d-\d\d\.db$/.test(n));
  for (const old of tooMany(names)) unlinkSync(path.join(folder, old));
  return target;
}

/** Which daily copies can go: the newest 7 stay, then one a week for 8 weeks, then one a month for a year. */
export function tooMany(names: string[]): string[] {
  const sorted = [...names].sort().reverse();
  const keep = new Set(sorted.slice(0, 7));
  const weeks = new Set<number>();
  const months = new Set<string>();
  for (const name of sorted) {
    const date = name.slice(8, 18);
    const week = Math.floor(Date.parse(date) / (7 * 86_400_000));
    if (weeks.size < 8 && !weeks.has(week)) {
      weeks.add(week);
      keep.add(name);
    }
    if (months.size < 12 && !months.has(date.slice(0, 7))) {
      months.add(date.slice(0, 7));
      keep.add(name);
    }
  }
  return sorted.filter((n) => !keep.has(n));
}
