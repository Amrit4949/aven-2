/* The switches of AI apps and the apps that have come, kept beside the library in a file of this computer only: never
   in the library, so that reading changes nothing there, nor in the Drive copy. Off until the owner switches it on. */

import { readFileSync } from 'node:fs';
import type { AgentApp, AgentDoor, AgentState } from '../../shared/agent';
import { writeWhole } from '../library/whole';

export interface AppRecord {
  door: AgentDoor;
  name: string;
  lastAt: number;
  readOnly?: boolean;
  stoppedAt?: number;
  /** When the owner last let it go on: the brake counts from here. */
  allowedAt?: number;
}
interface Stored {
  here: boolean;
  online: boolean;
  apps: AppRecord[];
}

/** So many apps are remembered; the one not seen longest is forgotten first, but never a stopped one. */
const MOST = 50;
/** A visit is written down at most so often: it waits for the disk. */
const SEEN = 60_000;

export const appId = (door: AgentDoor, name: string) => `${door}:${name}`;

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
      const apps = Array.isArray(d.apps) ? d.apps.filter((a) => typeof a?.name === 'string' && (a.door === 'here' || a.door === 'online')) : []; // prettier-ignore
      return { here: d.here === true, online: d.online === true, apps };
    } catch {
      // Missing or damaged: everything is off, which is the safe way round.
      return { here: false, online: false, apps: [] };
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

  private find(door: AgentDoor, name: string): AppRecord | undefined {
    return this.data.apps.find((a) => a.door === door && a.name === name);
  }
  /** Every app of this name, by whichever door it came: what it changed is counted by its name. */
  named(name: string): AppRecord[] {
    return this.data.apps.filter((a) => a.name === name);
  }
  /** The apps that came by this door. */
  at(door: AgentDoor): AppRecord[] {
    return this.data.apps.filter((a) => a.door === door);
  }
  /** The names that came online and never by the door on this computer. */
  onlyOnline(): string[] {
    const here = new Set(this.at('here').map((a) => a.name));
    return this.at('online').flatMap((a) => (here.has(a.name) ? [] : [a.name]));
  }
  private byId(id: string): AppRecord | undefined {
    return this.data.apps.find((a) => appId(a.door, a.name) === id);
  }

  /** An app has come. */
  visit(door: AgentDoor, name: string): AppRecord {
    const t = this.now();
    let app = this.find(door, name);
    const isNew = !app;
    if (!app) {
      app = { door, name, lastAt: t };
      this.data.apps.push(app);
      while (this.data.apps.length > MOST) {
        const old = [...this.data.apps].filter((a) => !a.stoppedAt && a !== app).sort((a, b) => a.lastAt - b.lastAt)[0];
        if (!old) break;
        this.data.apps.splice(this.data.apps.indexOf(old), 1);
      }
    }
    app.lastAt = t;
    const id = appId(door, name);
    if (isNew || t - (this.written.get(id) ?? 0) >= SEEN) {
      this.written.set(id, t);
      this.write();
    }
    return app;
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
  /** An online app is forgotten; it has to sign in again to come back. */
  disconnect(id: string): void {
    const app = this.byId(id);
    if (!app || app.door !== 'online') return;
    this.data.apps.splice(this.data.apps.indexOf(app), 1);
    this.write();
  }

  /** What is written down once more at the end, with the last visits. */
  close(): void {
    if (this.data.apps.length) this.write();
  }

  state(): AgentState {
    const apps: AgentApp[] = [...this.data.apps]
      .sort((a, b) => b.lastAt - a.lastAt)
      .map((a) => ({ id: appId(a.door, a.name), door: a.door, name: a.name, lastAt: a.lastAt, readOnly: a.readOnly === true, stopped: a.stoppedAt !== undefined })); // prettier-ignore
    return { here: this.data.here, online: this.data.online, apps };
  }
}
