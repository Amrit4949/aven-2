/* Safety copies: one whole, checked copy of the database for each day Aven is used. */

import { existsSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { dropPart } from './whole';

/** The day as this computer's clock shows it: 2026-12-22. */
export function dayOf(at: number): string {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
export const copyName = (at: number) => `library-${dayOf(at)}.db`;

/** A copy is opened only to be read, and nothing is made beside it. */
export function openCopy(file: string): DatabaseSync {
  const address = pathToFileURL(file);
  address.searchParams.set('immutable', '1');
  return new DatabaseSync(address, { readOnly: true });
}
/** Whether a copy is whole. */
export function copyIsSound(file: string): boolean {
  let copy: DatabaseSync | undefined;
  try {
    copy = openCopy(file);
    return (copy.prepare('PRAGMA quick_check').get() as { quick_check: string }).quick_check === 'ok';
  } catch {
    return false;
  } finally {
    copy?.close();
  }
}

const CHECK = `
const { parentPort, workerData } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
let sound = false;
try {
  const copy = new DatabaseSync(new URL(workerData), { readOnly: true });
  sound = copy.prepare('PRAGMA quick_check').get().quick_check === 'ok';
  copy.close();
} catch {}
parentPort.postMessage(sound);`;

/** The same, looked through beside the app: with 2,000 notes it takes 0.1 to 0.2 s, and the window would wait. */
export async function soundBeside(file: string): Promise<boolean> {
  const address = pathToFileURL(file);
  address.searchParams.set('immutable', '1');
  try {
    return await new Promise<boolean>((done, fail) => {
      const beside = new Worker(CHECK, { eval: true, workerData: address.href });
      beside.once('message', done);
      beside.once('error', fail);
      beside.once('exit', () => fail(new Error('It ended without an answer')));
    });
  } catch {
    return copyIsSound(file); // no second thread to be had
  }
}

function notesIn(file: string): number {
  let copy: DatabaseSync | undefined;
  try {
    copy = openCopy(file);
    return (copy.prepare('SELECT count(*) AS n FROM notes').get() as { n: number }).n;
  } catch {
    return 0;
  } finally {
    copy?.close();
  }
}

/** The copy was made, and is not in order. The library it was made from may not be either. */
export class CopyNotWhole extends Error {}

/** Makes a copy under this name. It counts only after it has been opened and checked. Returns its path. */
export async function copyAs(db: DatabaseSync, target: string, ready?: (part: string) => void): Promise<string> {
  const part = `${target}.part`;
  dropPart(part);
  try {
    writeFileSync(part, ''); // SQLite only says that it cannot open the file; this says why
    await backup(db, part);
    if (!(await soundBeside(part))) throw new CopyNotWhole('The safety copy is not whole');
    ready?.(part);
    renameSync(part, target);
  } catch (e) {
    dropPart(part); // half a copy on a full disk would keep the room that the notes need
    throw e;
  }
  return target;
}

/** Makes today's copy, and thins out the older ones. Returns its path. */
export async function makeCopy(db: DatabaseSync, folder: string, at: number): Promise<string> {
  const target = path.join(folder, copyName(at));
  await copyAs(db, target, (part) => {
    // No note's row is ever removed. So a copy of today that has more notes than this one holds
    // something that has since been lost: it is kept under a name of its own, and never thinned out.
    if (existsSync(target) && notesIn(target) > notesIn(part)) renameSync(target, path.join(folder, `kept-${at}.db`));
  });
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
