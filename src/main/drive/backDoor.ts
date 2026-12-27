/* What the window can ask about bringing notes back: whether there is a copy, what is in it, and to bring it. The
   window never names a place; the folder is found, chosen in the system's dialog, or the one chosen for the copy. */

import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { News } from '../../shared/api';
import type { BackAsk, BackFrom, BackLook, BroughtBack } from '../../shared/back';
import type { Library } from '../library/library';
import { BringBack } from './back';
import { RealDisk, type Disk } from './disk';
import type { DriveDoor } from './door';
import { driveSetting, type Drive } from './drive';
import { ABOUT } from './folder';
import { openCopyOf, type Opened } from './look';
import { FOLDER } from './place';

export interface BackNeeds {
  library: () => Library;
  drive: Drive;
  door: DriveDoor;
  /** A folder for what is fetched to be looked through. It is emptied at each start. */
  work: string;
  tell: (news: News) => void;
  disk?: Disk;
}

export class BackDoor {
  private readonly disk: Disk;
  private opened: Opened | null = null;
  private busy = false;
  private stopping = false;
  private readonly swept: Promise<unknown>;

  constructor(private readonly on: BackNeeds) {
    this.disk = on.disk ?? new RealDisk();
    this.swept = this.sweep(); // what a stop in the middle left behind
  }
  private sweep(): Promise<unknown> {
    return rm(this.on.work, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }
  get atWork(): boolean {
    return this.busy;
  }

  /** At the first start: whether to ask for a copy, and whether one was found in Google Drive. Nothing is written. */
  async offer(): Promise<{ ask: boolean; found: boolean }> {
    const library = this.on.library();
    if (!library.isNew() || library.setting('backAsked')) return { ask: false, found: false };
    const folder = await this.on.door.find();
    const about = folder && (await this.disk.facts(path.join(folder, FOLDER, ABOUT)).catch(() => null));
    return { ask: true, found: Boolean(about) };
  }

  private async folder(from: BackFrom): Promise<string | null> {
    switch (from) {
      case 'found':
        return this.on.door.find();
      case 'own':
        return driveSetting(this.on.library()).folder;
      case 'chosen':
        return this.on.door.library;
      case 'ask':
        return this.on.door.askFor('Choose the folder "Aven Library", or an "Everything from Aven" folder');
      default:
        throw new Error('Not allowed');
    }
  }

  /** Opens a copy and counts what is in it. It stays open until it is brought back or left. */
  async look(from: BackFrom): Promise<BackLook> {
    if (this.busy) throw new Error('Not allowed');
    this.busy = true;
    try {
      this.opened = null;
      await this.swept;
      await this.sweep();
      const chosen = await this.folder(from);
      if (!chosen) return { ok: false, why: 'cancelled' };
      const work = path.join(this.on.work, String(Date.now()));
      const { look, opened } = await openCopyOf(this.disk, this.on.library(), chosen, work);
      this.opened = opened;
      return look;
    } catch (e) {
      await this.sweep(); // on a full disk half a file would keep the room that the notes need
      throw e;
    } finally {
      this.busy = false;
    }
  }

  /** Null: the list of notebooks cannot be read now, and nothing was written. */
  async bring(ask: BackAsk): Promise<BroughtBack | null> {
    const { opened } = this;
    if (this.busy || !opened) throw new Error('Not allowed');
    this.busy = true;
    this.stopping = false;
    try {
      // Nothing is written into the folder while it is read.
      return await this.on.drive.apart(() =>
        new BringBack(this.on.library(), opened, {
          disk: this.disk,
          history: ask?.history === true,
          stop: () => this.stopping,
          tell: this.bar(),
        }).run(),
      );
    } finally {
      this.opened = null;
      this.busy = false;
      await this.sweep();
    }
  }
  private bar(): (done: number, total: number) => void {
    let last = 0;
    return (done, total) => {
      if (done < total && Date.now() - last < 50) return;
      last = Date.now();
      this.on.tell({ about: 'back', done: Math.min(done, total), total });
    };
  }

  stop(): void {
    this.stopping = true;
  }
  /** Not now: what was fetched to look into is let go. */
  async leave(): Promise<void> {
    if (this.busy) return;
    this.opened = null;
    await this.sweep();
  }
}
