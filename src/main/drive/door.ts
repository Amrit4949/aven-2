/* What the window can ask about the Drive copy: switching it on and off, choosing its folder, and how it stands. The
   window never names a place: it says "the one you found" or "the one above", and the system's own dialog asks for any
   other. Nothing is made or written before the person has chosen. */

import path from 'node:path';
import type { ChooseHow, Chosen, CopyState } from '../../shared/drive';
import type { Library } from '../library/library';
import { why } from '../library/trouble';
import { RealDisk, type Disk } from './disk';
import { driveSetting, type Drive } from './drive';
import { aboutOf, makeFolder, whose } from './folder';
import { above, findDrive, FOLDER, inDrive, type KeepOut } from './place';

export interface DoorNeeds {
  library: () => Library;
  drive: Drive;
  keepOut: () => KeepOut;
  /** Where to look for Google Drive. */
  roots: () => string[];
  /** The system's dialog for a folder, opened at a place. Null: nothing was chosen. */
  ask: (title: string, at: string | null) => Promise<string | null>;
  /** Shows a folder in the program the computer has for it. */
  show: (folder: string) => Promise<void>;
  computer: string;
  disk?: Disk;
  /** For looking whether a folder is there at all: a drive that does not answer must not be waited for. */
  quick?: Disk;
}

export class DriveDoor {
  private readonly disk: Disk;
  /** Kept, not made anew for each look: every drive that hangs holds one of the few threads that read files. */
  private readonly quick: Disk;
  private found: string | null = null;
  /** The folder that was chosen last, in which "Aven Library" lies or was to be made. */
  private chosen: string | null = null;
  private over: string | null = null;
  private busy = false;

  constructor(private readonly on: DoorNeeds) {
    this.disk = on.disk ?? new RealDisk();
    this.quick = on.quick ?? new RealDisk(1500);
  }

  state(): CopyState {
    return this.on.drive.state();
  }

  /** Looks for Google Drive on this computer. */
  async find(): Promise<string | null> {
    return (this.found = await findDrive(this.quick, this.on.roots()));
  }
  /** "Aven Library" in the folder that was chosen last, for bringing it in. */
  get library(): string | null {
    return this.chosen && path.join(this.chosen, FOLDER);
  }
  /** Lets the system ask for a folder. */
  async askFor(title: string): Promise<string | null> {
    this.found ??= await this.find();
    return this.on.ask(title, this.found);
  }

  async choose(how: ChooseHow): Promise<Chosen> {
    if (this.busy || !['ask', 'found', 'above', 'sure'].includes(how)) throw new Error('Not allowed');
    this.busy = true;
    try {
      const parent =
        how === 'ask'
          ? await this.askFor('Choose the folder in which Aven makes "Aven Library"')
          : how === 'found'
            ? await this.find()
            : how === 'above'
              ? this.over
              : this.chosen;
      if (parent === null) return { how: 'cancelled' };
      return await this.take(parent, how === 'sure');
    } catch (e) {
      return { how: 'wrong', why: why(e) };
    } finally {
      this.busy = false;
    }
  }

  private async take(parent: string, sure: boolean): Promise<Chosen> {
    const { library, drive, keepOut, computer } = this.on;
    this.chosen = parent;
    this.over = null;
    const lib = library();
    const goes = await inDrive(this.disk, parent, this.found);
    const made = await drive.apart(() =>
      makeFolder(lib, this.disk, parent, {
        computer,
        keepOut: keepOut(),
        sure,
        taken: (folder) => lib.saveSetting('drive', { on: true, folder, inDrive: goes }),
      }),
    );
    switch (made.how) {
      case 'new':
      case 'ours':
        drive.changed();
        return { how: 'on', inDrive: goes };
      case 'long':
        return { how: 'long' };
      case 'other':
        return { how: 'other', computer: made.about?.computer ?? null };
      case 'moved':
        return { how: 'moved', computer: made.about?.computer ?? '' };
      default:
        this.over = await above(this.disk, parent, keepOut());
        return { how: made.how, above: this.over };
    }
  }

  /** Switches the copy off, or on again in the folder it had. Off, nothing there is touched. */
  async turn(on: boolean): Promise<Chosen> {
    const { library, drive } = this.on;
    const { folder, inDrive: goes } = driveSetting(library());
    if (!on) {
      library().saveSetting('drive', { on: false, folder, inDrive: goes });
      drive.changed();
      return { how: 'cancelled' };
    }
    if (folder === null) return { how: 'cancelled' };
    // A folder that is not there now is waited for, and one that is not ours is asked about.
    const owner = await whose(this.disk, folder, library().libraryId()).catch(() => 'gone' as const);
    if (owner === 'other') return this.onceMore(path.dirname(folder));
    library().saveSetting('drive', { on: true, folder, inDrive: goes });
    drive.changed();
    return { how: 'on', inDrive: goes };
  }
  private async onceMore(parent: string): Promise<Chosen> {
    this.chosen = parent;
    return this.choose('sure');
  }

  /** Holds every file there against what it should be, and writes those that differ. */
  again(): void {
    if (!driveSetting(this.on.library()).on) throw new Error('Not allowed');
    this.on.library().copyAgain();
    this.on.drive.changed();
  }
  /** Opens the folder of the copy, and nothing else: the setting may hold anything. */
  async open(): Promise<void> {
    const { folder } = driveSetting(this.on.library());
    if (folder === null || path.basename(folder) !== FOLDER || !(await aboutOf(this.disk, folder)))
      throw new Error('[missing] The folder is not there');
    await this.on.show(folder);
  }
  seen(): void {
    this.on.library().theirsSeen();
  }
}
