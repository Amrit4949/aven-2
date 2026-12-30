/* The last things that went wrong, each as its kind and its time only, for "Copy facts for help". Never the words of
   an error: they can hold a path, a name or words of a note. Kept beside the library, not in it, since the library
   may be what fails. */

import { readFileSync, writeFileSync } from 'node:fs';
import { WHYS, type Why } from '../../shared/api';

export interface Trouble {
  at: number;
  why: Why;
}
const KEPT = 20;
/** Beyond this there are no dates. */
const LAST = 8.64e15;

/** What of a kept file can be trusted: entries with a known kind and a time, and nothing else of them. */
export function troublesIn(text: string): Trouble[] {
  try {
    const all = JSON.parse(text) as unknown;
    if (!Array.isArray(all)) return [];
    return all
      .filter(
        (t): t is Trouble =>
          Number.isFinite((t as Trouble)?.at) && Math.abs(t.at) <= LAST && WHYS.includes((t as Trouble)?.why),
      )
      .map((t) => ({ at: t.at, why: t.why }))
      .slice(-KEPT);
  } catch {
    return [];
  }
}

export class Troubles {
  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {}

  list(): Trouble[] {
    try {
      return troublesIn(readFileSync(this.file, 'utf8'));
    } catch {
      return [];
    }
  }

  /** Never throws: the trouble that is being noted matters more than the note of it. */
  add(why: Why): void {
    try {
      writeFileSync(this.file, JSON.stringify([...this.list(), { at: this.now(), why }].slice(-KEPT)));
    } catch {
      // A full disk, or a folder that may not be written to.
    }
  }
}
