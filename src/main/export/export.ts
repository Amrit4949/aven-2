/* Getting notes out, as the window asks for it: a folder is chosen in the system's dialog, checked, and written
   into. One export at a time, which can be stopped. */

import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { News } from '../../shared/api';
import type { ExportDone, ExportWhat } from '../../shared/export';
import type { Disk } from '../drive/disk';
import type { KeepOut } from '../drive/place';
import type { Library } from '../library/library';
import { why } from '../library/trouble';
import { exportEverything, NotAll } from './everything';
import { exportMarkdown, Stopped, TooDeep } from './markdown';
import { noPlace } from './newFile';

export interface ExportNeeds {
  library: () => Library;
  /** The system's dialog for a folder. Null: nothing was chosen. */
  ask: (title: string) => Promise<string | null>;
  tell: (news: News) => void;
  keepOut: () => KeepOut;
  disk: Disk;
  /** A folder of Aven's own for the snapshot of "Everything". It is emptied at each start. */
  work: string;
  computer: string;
  failed: (error: unknown) => void;
}

const given = (what: unknown): ExportWhat => {
  const w = (typeof what === 'object' && what !== null ? what : {}) as Record<string, unknown>;
  if (typeof w.note === 'string') return { note: w.note };
  if (typeof w.notebook === 'string') return { notebook: w.notebook };
  if (w.all === true) return { all: true };
  throw new Error('Not allowed');
};

export class Exporting {
  private busy = false;
  private stopping = false;
  private told = 0;
  private readonly swept: Promise<unknown>;

  constructor(private readonly on: ExportNeeds) {
    this.swept = rm(on.work, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }

  stop(): void {
    this.stopping = true;
  }

  markdown(what: ExportWhat): Promise<ExportDone> {
    const asked = given(what);
    return this.job('Choose the folder for the Markdown files', async (library, folder) => {
      const done = await exportMarkdown({
        library,
        folder,
        what: asked,
        stopped: () => this.stopping,
        tell: this.bar(),
      });
      return { how: 'done', ...done };
    });
  }

  everything(): Promise<ExportDone> {
    return this.job('Choose the folder for the export of everything', async (library, folder) => {
      await this.swept;
      const done = await exportEverything({
        library,
        folder,
        work: path.join(this.on.work, String(Date.now())),
        computer: this.on.computer,
        stopped: () => this.stopping,
        tell: this.bar(),
        failed: this.on.failed,
      });
      return { how: 'done', ...done };
    });
  }

  private bar(): (done: number, total: number) => void {
    return (done, total) => {
      if (done < total && done && Date.now() - this.told < 50) return;
      this.told = Date.now();
      this.on.tell({ about: 'export', done, total });
    };
  }

  private async job(
    title: string,
    work: (library: Library, folder: string) => Promise<ExportDone>,
  ): Promise<ExportDone> {
    if (this.busy) throw new Error('Not allowed');
    this.busy = true;
    this.stopping = false;
    try {
      const library = this.on.library();
      const folder = await this.on.ask(title);
      if (folder === null) return { how: 'cancelled' };
      const no = await noPlace(this.on.disk, folder, this.on.keepOut());
      if (no) return { how: 'refused', why: no };
      return await work(library, folder);
    } catch (e) {
      if (e instanceof Stopped) return { how: 'stopped', name: e.wrote };
      if (e instanceof TooDeep) return { how: 'long' };
      if (e instanceof NotAll) {
        this.on.failed(e);
        return { how: 'wrong', why: e.doing === 'full' ? 'full' : 'other' };
      }
      this.on.failed(e);
      return { how: 'wrong', why: why(e) };
    } finally {
      this.busy = false;
    }
  }
}
