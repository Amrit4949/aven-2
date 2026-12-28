/* The switches of AI apps and the apps that have come, kept beside the library in a file of this computer only: never
   in the library, so that reading changes nothing there, nor in the Drive copy. Off until the owner switches it on.

   On this computer an app is only the name it gives. Online it is its sign-in: there is a record from the moment the
   owner lets it in until the owner disconnects it, and without the record nothing is answered. */

import { readFileSync } from 'node:fs';
import type { AgentApp, AgentDoor, AgentState } from '../../shared/agent';
import { writeWhole } from '../library/whole';
import type { Who } from './types';

export interface AppRecord {
  door: AgentDoor;
  name: string;
  lastAt: number;
  /** Online: the sign-in, and the client it came by. */
  signin?: string;
  client?: string;
  /** Online: the site the owner was sent back to. */
  site?: string;
  readOnly?: boolean;
  stoppedAt?: number;
  /** When the owner last let it go on: the brake counts from here. */
  allowedAt?: number;
}
interface Stored {
  here: boolean;
  online: boolean;
  /** Online apps may make Aven fetch a picture from a web address. */
  fetch: boolean;
  apps: AppRecord[];
}

/** So many apps of this computer are remembered; the one not seen longest is forgotten first, but never a stopped one.
    Online apps are counted by their sign-ins (`online/store.ts`). */
const MOST = 50;
/** A visit is written down at most so often: it waits for the disk. */
const SEEN = 60_000;

export const appId = (app: Pick<AppRecord, 'door' | 'name' | 'signin'>) =>
  app.door === 'online' ? `online:${app.signin}` : `here:${app.name}`;

const whole = (a: AppRecord) =>
  typeof a?.name === 'string' && (a.door === 'here' || (a.door === 'online' && typeof a.signin === 'string'));
const nothing = (): Stored => ({ here: false, online: false, fetch: false, apps: [] });

export class Apps {
  private data: Stored;
  private written = new Map<string, number>();

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.read();
  }

  private read(): Stored {
    try {
      const d = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Stored>;
      const apps = Array.isArray(d.apps) ? d.apps.filter(whole) : [];
      return { here: d.here === true, online: d.online === true, fetch: d.fetch === true, apps };
    } catch {
      // Missing or damaged: everything is off, which is the safe way round.
      return nothing();
    }
  }

  private write(): void {
    writeWhole(this.file, new TextEncoder().encode(JSON.stringify(this.data)));
  }

  on(door: AgentDoor): boolean {
    return this.data[door];
  }
  turn(door: AgentDoor, on: boolean): void {
    this.data[door] = on;
    this.write();
  }
  fetches(): boolean {
    return this.data.fetch;
  }
  letFetch(on: boolean): void {
    this.data.fetch = on;
    this.write();
  }

  /** The apps that came by this door. */
  at(door: AgentDoor): AppRecord[] {
    return this.data.apps.filter((a) => a.door === door);
  }
  find(who: Who): AppRecord | undefined {
    return this.data.apps.find((a) =>
      who.door === 'online' ? a.door === 'online' && a.signin === who.signin : a.door === 'here' && a.name === who.name,
    );
  }
  private byId(id: string): AppRecord | undefined {
    return this.data.apps.find((a) => appId(a) === id);
  }

  /** An app has come. Online only one that was let in; null: it is not, or not any more. */
  visit(who: Who): AppRecord | null {
    const t = this.now();
    let app = this.find(who);
    const isNew = !app;
    if (!app) {
      if (who.door === 'online') return null;
      app = { door: 'here', name: who.name, lastAt: t };
      this.data.apps.push(app);
      const here = () => this.at('here');
      while (here().length > MOST) {
        const old = here()
          .filter((a) => !a.stoppedAt && a !== app)
          .sort((a, b) => a.lastAt - b.lastAt)[0];
        if (!old) break;
        this.data.apps.splice(this.data.apps.indexOf(old), 1);
      }
    }
    app.lastAt = t;
    const id = appId(app);
    if (isNew || t - (this.written.get(id) ?? 0) >= SEEN) {
      this.written.set(id, t);
      this.write();
    }
    return app;
  }

  /** The owner let an online app in. What held the same client back holds its new sign-in too: signing in again is no
      way past "Only read" or the brake. */
  letIn(signin: string, name: string, client: string, site?: string): void {
    const same = this.at('online').filter((a) => a.client === client);
    const stopped = same.find((a) => a.stoppedAt !== undefined);
    this.data.apps.push({
      door: 'online',
      signin,
      client,
      name,
      ...(site ? { site } : {}),
      lastAt: this.now(),
      ...(same.some((a) => a.readOnly) ? { readOnly: true } : {}),
      ...(stopped ? { stoppedAt: stopped.stoppedAt } : {}),
    });
    this.write();
  }

  stop(app: AppRecord): void {
    app.stoppedAt = this.now();
    this.write();
  }
  letOn(id: string): void {
    const app = this.byId(id);
    if (!app) return;
    delete app.stoppedAt;
    app.allowedAt = this.now();
    this.write();
  }
  readOnly(id: string, on: boolean): void {
    const app = this.byId(id);
    if (!app || app.door !== 'online') return;
    app.readOnly = on;
    this.write();
  }
  /** An online app is forgotten; it has to be let in again to come back. Answers its sign-in. */
  disconnect(id: string): string | null {
    const app = this.byId(id);
    if (!app || app.door !== 'online') return null;
    this.data.apps.splice(this.data.apps.indexOf(app), 1);
    this.write();
    return app.signin!;
  }
  /** Every online app, or those whose sign-in is no longer there. */
  forgetOnline(keep: ReadonlySet<string> = new Set()): void {
    const left = this.data.apps.filter((a) => a.door === 'here' || keep.has(a.signin!));
    if (left.length === this.data.apps.length) return;
    this.data.apps = left;
    this.write();
  }

  /** What is written down once more at the end, with the last visits. */
  close(): void {
    if (this.data.apps.length) this.write();
  }

  state(): Pick<AgentState, 'here' | 'online' | 'apps'> {
    const apps: AgentApp[] = [...this.data.apps]
      .sort((a, b) => b.lastAt - a.lastAt)
      .map((a) => ({
        id: appId(a),
        door: a.door,
        name: a.name,
        lastAt: a.lastAt,
        site: typeof a.site === 'string' ? a.site : null,
        readOnly: a.readOnly === true,
        stopped: a.stoppedAt !== undefined,
      }));
    return { here: this.data.here, online: this.data.online, apps };
  }
}
