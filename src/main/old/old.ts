/* What the window can ask about the old Aven: whether it is there, what is in it, and to bring it in.
   Paths never leave the main process. */

import { app, dialog, type BrowserWindow } from 'electron';
import { rmSync } from 'node:fs';
import path from 'node:path';
import type { News } from '../../shared/api';
import type { BroughtIn, InkDone, LeaveOut, OldFrom, OldLook } from '../../shared/old';
import type { Library } from '../library/library';
import { bringIn, lookAt } from './bring';
import { openBundle } from './bundle';
import { openDrive } from './drive';
import { placeInk } from './ink';
import { openOldPage } from './oldPage';
import { hasOldFolder, openProfile } from './profile';
import { CannotRead, type OldLibrary } from './types';

/** Where the old Aven kept its things. A test names a folder of its own, and without one there is none:
    a test must never meet a real old library. */
export function oldFolder(): string | null {
  if (process.env.AVEN_PROFILE) return process.env.AVEN_OLD ? path.resolve(process.env.AVEN_OLD) : null;
  return path.join(app.getPath('appData'), 'Aven');
}

export class Old {
  private readonly work: string;
  private open: { from: OldFrom; library: OldLibrary } | null = null;
  private busy = false;
  private stopping = false;

  constructor(
    userData: string,
    private readonly library: () => Library,
    private readonly win: () => BrowserWindow | null,
    private readonly tell: (news: News) => void,
  ) {
    this.work = path.join(userData, 'OldWork');
    this.sweep(); // what a stop in the middle left behind
  }
  private sweep(): void {
    try {
      rmSync(this.work, { recursive: true, force: true });
    } catch {
      // Held for a moment longer. It is a copy, and goes at the next start.
    }
  }

  get atWork(): boolean {
    return this.busy;
  }

  find(): { here: boolean } {
    return { here: hasOldFolder(oldFolder()) };
  }

  /** Opens a copy and counts what is in it. It stays open until it is brought in or left. */
  async look(from: OldFrom): Promise<OldLook> {
    if (this.busy) throw new Error('Not allowed');
    this.busy = true;
    try {
      await this.shut();
      const library = await this.reader(from);
      if (!library) return { ok: false, why: 'cancelled' };
      this.open = { from, library };
      // The old Aven wrote notes of its own at its first start. Not one note is a sign that something is wrong.
      if (!library.notes.length) throw new CannotRead('empty');
      return await lookAt(library, from, this.library());
    } catch (e) {
      await this.shut();
      if (e instanceof CannotRead) return { ok: false, why: e.why, need: e.need };
      throw e;
    } finally {
      this.busy = false;
    }
  }
  private async reader(from: OldFrom): Promise<OldLibrary | null> {
    if (from === 'here') {
      const folder = oldFolder();
      if (!folder) throw new CannotRead('none');
      // A folder of its own each time: Chromium keeps what it once opened by its path.
      return openProfile(folder, path.join(this.work, String(Date.now())));
    }
    const win = this.win();
    const drive = from === 'drive';
    const ask = {
      title: drive ? 'Choose the folder "Aven Notes"' : 'Choose the file aven-export.json',
      properties: [drive ? ('openDirectory' as const) : ('openFile' as const)],
      ...(drive ? {} : { filters: [{ name: 'Export of Aven', extensions: ['json'] }] }),
    };
    const { filePaths } = await (win ? dialog.showOpenDialog(win, ask) : dialog.showOpenDialog(ask));
    const [chosen] = filePaths;
    if (!chosen) return null;
    return drive ? openDrive(chosen) : openBundle(chosen);
  }

  async bring(leave: LeaveOut): Promise<BroughtIn> {
    if (this.busy || !this.open) throw new Error('Not allowed');
    this.busy = true;
    this.stopping = false;
    const { from, library } = this.open;
    try {
      return await bringIn(this.library(), library, {
        from,
        leave: { empty: leave.empty === true, samples: leave.samples === true },
        stop: () => this.stopping,
        tell: this.bar(false),
      });
    } finally {
      await this.shut();
      this.busy = false;
    }
  }

  private bar(ink: boolean): (done: number, total: number) => void {
    let last = 0;
    return (done, total) => {
      // The bar moves, and the window has time for more than that.
      if (done < total && Date.now() - last < 50) return;
      last = Date.now();
      this.tell({ about: 'old', done, total, ink });
    };
  }

  /** Pen marks that came with the notes wait in the library until this is asked for. It needs no old library. */
  waiting(): number {
    return this.library().waitingInk(false).length;
  }
  async place(again: boolean, last: string | null): Promise<InkDone> {
    if (this.busy) throw new Error('Not allowed');
    this.busy = true;
    this.stopping = false;
    try {
      return await placeInk({
        library: this.library(),
        open: openOldPage,
        again: again === true,
        last: typeof last === 'string' ? last : null,
        stop: () => this.stopping,
        tell: this.bar(true),
      });
    } finally {
      this.busy = false;
    }
  }

  stop(): void {
    this.stopping = true;
  }
  /** Not now: the copy is let go. */
  async leave(): Promise<void> {
    if (!this.busy) await this.shut();
  }
  private async shut(): Promise<void> {
    const { open } = this;
    this.open = null;
    await open?.library.close().catch(() => undefined);
  }
}
