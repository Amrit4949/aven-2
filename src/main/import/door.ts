/* What the window asks about files coming in. The places of what was chosen stay here: the window hears names and
   numbers only. Nothing is written before the person pressed "Bring in". */

import { PLAIN } from '../../shared/trouble';
import type { News } from '../../shared/api';
import { KINDS, type ImportAsk, type ImportLook, type ImportOutcome } from '../../shared/import/types';
import type { Files } from '../files/files';
import type { Library } from '../library/library';
import { why } from '../library/trouble';
import { runImport, type Tools } from './bring';
import type { ReadingPage } from './page';

export interface ImportingOptions {
  library: () => Library;
  files: Files;
  page: () => Promise<ReadingPage>;
  tell: (news: News) => void;
  /** The system's dialog; null when it was left. */
  choose: (kind: 'files' | 'folder', endings: string[]) => Promise<string[] | null>;
  /** After notes came in. */
  wrote: () => void;
  failed: (error: unknown) => void;
}

/** How often the window hears how far it is, in ms. */
const TOLD = 100;

export class Importing {
  private chosen: string[] = [];
  private stopping = false;
  private working = false;
  private last = 0;

  constructor(private readonly options: ImportingOptions) {}

  /** Whether a run is going on: old notes and those of the Drive copy wait then. */
  get atWork(): boolean {
    return this.working;
  }

  async pick(kind: 'files' | 'folder'): Promise<boolean> {
    if (this.working) return false;
    const chosen = await this.options.choose(kind === 'folder' ? 'folder' : 'files', Object.keys(KINDS));
    if (!chosen?.length) return false;
    this.chosen = chosen;
    return true;
  }

  /** Files that were dropped onto the window, or given to Aven by Windows. */
  offer(paths: string[]): boolean {
    if (this.working || !paths.length) return false;
    this.chosen = paths;
    return true;
  }

  /** Whether something waits to be brought in. */
  waiting(): boolean {
    return this.chosen.length > 0 && !this.working;
  }

  private tools(phase: 'look' | 'bring'): Tools {
    return {
      library: this.options.library,
      files: this.options.files,
      page: this.options.page,
      tell: (done, total, notes) => {
        const now = Date.now();
        if (now - this.last < TOLD && done < total) return;
        this.last = now;
        this.options.tell({ about: 'import', phase, done, total, notes });
      },
      stop: () => this.stopping,
    };
  }

  private async alone<T>(work: () => Promise<T>): Promise<T> {
    if (this.working) throw new Error('Not allowed');
    this.working = true;
    this.stopping = false;
    try {
      return await work();
    } finally {
      this.working = false;
    }
  }

  /** What would come in. Null: nothing is chosen. */
  look(): Promise<ImportLook | null> {
    const chosen = this.chosen;
    if (!chosen.length) return Promise.resolve(null);
    return this.alone(async () => (await runImport(chosen, null, this.tools('look'))).look);
  }

  bring(ask: ImportAsk): Promise<ImportOutcome> {
    const chosen = this.chosen;
    if (!chosen.length) return Promise.resolve({ ok: false, why: 'nothing', report: null });
    const into = 'name' in ask.into ? { name: String(ask.into.name).slice(0, 200) } : { id: String(ask.into.id) };
    return this.alone(async (): Promise<ImportOutcome> => {
      try {
        const { report } = await runImport(chosen, { into, again: ask.again === true }, this.tools('bring'));
        if (!report.stopped) this.chosen = [];
        return { ok: true, report };
      } catch (e) {
        this.options.failed(e);
        const reason = why(e);
        this.options.tell({ about: 'trouble', text: `Bringing in stopped: ${PLAIN[reason]}.` });
        return { ok: false, why: reason, report: null };
      } finally {
        this.options.wrote();
      }
    });
  }

  stop(): void {
    this.stopping = true;
  }

  leave(): void {
    this.stopping = true;
    if (!this.working) this.chosen = [];
  }
}
