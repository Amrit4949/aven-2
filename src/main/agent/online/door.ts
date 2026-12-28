/* The online door as the owner switches it. Its switch is off at first: then nothing listens. Switched on, it listens on
   this computer only. "Go online" has Tailscale bring the owner's address to it; "Go offline" closes that again and ends
   every app's tokens, so that each has to be let in anew. Quitting Aven closes the address and keeps the tokens. */

import path from 'node:path';
import type { MadeClient, WebDoor, WebStatus } from '../../../shared/agent';
import { toolsOf } from '../actions';
import type { Agent } from '../agent';
import { appName } from '../appName';
import { appId, type Apps } from '../apps';
import { clientAddress, describedClient, type Described } from './cimd';
import { DoorServer } from './http';
import { isAppSite } from './known';
import { answerMessage } from './protocol';
import { SignInDoor } from './signIn';
import { Store } from './store';

/** What brings the owner's address to the door: Tailscale's Funnel. */
export interface Funnel {
  /** This computer's name on the owner's own network, or why there is none. */
  find: () => Promise<{ name: string } | Trouble>;
  /** Opens the address to this port; `dropped` is called if it closes by itself later. */
  open: (port: number, dropped: () => void) => Promise<{ ok: true } | Trouble>;
  close: () => void;
}
export interface Trouble {
  trouble: string;
  /** Tailscale's page about it. */
  link: string | null;
}

export interface OnlineOptions {
  /** Aven's data folder. */
  data: string;
  apps: Apps;
  agent: () => Agent;
  funnel: Funnel;
  /** A test's own small web server, from which descriptions may be fetched. */
  testWeb: string | null;
  /** How long to wait before the address is tried again. */
  again?: number;
  perApp?: number;
  times?: { head: number; whole: number };
  /** Something that Settings shows, or whether Aven stays open, has changed. */
  changed: () => void;
  failed: (error: unknown) => void;
  describe?: (clientId: string) => Promise<Described>;
  now?: () => number;
}

const AGAIN = 30_000;
/** What strangers cause is told to the window at most so often. */
const TELL = 250;
const NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/;

export class OnlineDoor {
  private readonly store: Store;
  private readonly signIn: SignInDoor;
  private readonly server: DoorServer;
  private readonly tools: () => ReturnType<typeof toolsOf>;
  /** The owner's address, while it is opening or open. */
  private public: string | null = null;
  private opening = false;
  private trouble: Trouble | null = null;
  private retry: NodeJS.Timeout | undefined;
  /** Each press and each switch is one of its own; what an older one still waits for is dropped. */
  private turnNo = 0;
  private listening: Promise<boolean> | null = null;
  private tried: ReturnType<typeof toolsOf> | null = null;
  private telling: NodeJS.Timeout | undefined;
  private turnedAway: WebDoor['turnedAway'] = null;

  constructor(private readonly options: OnlineOptions) {
    const now = options.now ?? Date.now;
    this.store = new Store(path.join(options.data, 'ai-online.json'), now);
    // An app in the list without its sign-in, or a sign-in without its app, is neither.
    options.apps.forgetOnline(this.store.signins());
    const known = new Set(options.apps.at('online').map((a) => a.signin!));
    for (const id of this.store.signins()) if (!known.has(id)) this.store.end(id);
    this.signIn = new SignInDoor({
      store: this.store,
      now,
      base: () => this.base(),
      isDescription: (id) => clientAddress(id, options.testWeb) !== null,
      describe: options.describe ?? ((id) => describedClient(id, options.testWeb)),
      hooks: {
        letIn: (signin, name, client, site) => {
          options.apps.letIn(signin, name, client, site);
          options.changed();
        },
        ended: (signin) => {
          options.apps.disconnect(appId({ door: 'online', signin, name: '' }));
          options.changed();
        },
        changed: () => this.tellSoon(),
      },
    });
    this.server = new DoorServer({
      signIn: this.signIn,
      signinOf: (token) => this.signinOf(token),
      message: (signin, headers, message) => this.message(signin, headers, message),
      hosts: () => (this.public ? [this.public, `${this.public}:443`] : [`127.0.0.1:${this.server.port}`]),
      stillIn: (signin) => this.stillIn(signin),
      // On this computer alone only the door's own: a web page in the owner's browser could reach it there. At the
      // owner's address, where anybody can knock without a browser, the sites of Claude and Gemini too, in case their
      // servers name themselves. No answer ever allows a page to read it (no CORS header), whatever it names.
      appOrigin: (origin) => this.public !== null && isAppSite(origin),
      turnedAway: (origin) => this.away(origin),
      isPublic: () => this.public !== null,
      base: () => this.base(),
      ...(options.perApp ? { perApp: options.perApp } : {}),
      ...(options.times ? { times: options.times } : {}),
      now,
      failed: options.failed,
    });
    this.tools = () => (this.tried ??= toolsOf(options.agent().actions));
  }

  private tellSoon(): void {
    this.telling ??= setTimeout(() => {
      this.telling = undefined;
      this.options.changed();
    }, TELL);
    this.telling.unref();
  }

  /** Remembered for Settings, so that an app that cannot sign in for this can be told: the site alone, in memory. */
  private away(origin: string): void {
    const url = URL.canParse(origin) ? new URL(origin) : null;
    if (!url || url.protocol !== 'https:' || !/^[a-z0-9.-]{1,80}$/.test(url.hostname)) return;
    this.turnedAway = { site: url.hostname, at: (this.options.now ?? Date.now)() };
    this.tellSoon();
  }

  private base(): string {
    return this.public ? `https://${this.public}` : `http://127.0.0.1:${this.server.port}`;
  }

  private signinOf(token: string): string | null {
    if (!this.options.apps.on('online')) return null;
    const signin = this.store.access(token, this.signIn.resource);
    return signin && this.options.apps.find({ door: 'online', name: '', signin }) ? signin : null;
  }

  private stillIn(signin: string): boolean {
    const { apps } = this.options;
    return apps.on('online') && this.store.signins().has(signin) && apps.find({ door: 'online', name: '', signin }) !== undefined; // prettier-ignore
  }

  private async message(signin: string, headers: Record<string, string>, message: unknown) {
    const record = this.options.apps.find({ door: 'online', name: '', signin });
    const name = record?.name ?? '';
    return answerMessage(
      {
        tools: this.tools(),
        call: (action, input) => this.options.agent().call('online', name, action, input, signin),
      },
      this.signIn.resource,
      headers,
      message,
    );
  }

  /** Listens on the port chosen once, or if another program has it, on a new one that is then kept. */
  private listen(): Promise<boolean> {
    if (this.server.port !== null) return Promise.resolve(true);
    return (this.listening ??= (async () => {
      try {
        let port: number;
        try {
          port = await this.server.listen(this.store.port);
        } catch (e) {
          if (!this.store.port) throw e;
          port = await this.server.listen(0);
        }
        if (port !== this.store.port) this.store.port = port;
        return true;
      } catch (e) {
        this.options.failed(e);
        this.trouble = { trouble: 'Aven could not open its door on this computer.', link: null };
        return false;
      } finally {
        this.listening = null;
      }
    })());
  }

  /** At each start: what the switch and the last press say. */
  async start(): Promise<void> {
    if (!this.options.apps.on('online')) return;
    if (!(await this.listen())) return;
    if (this.store.wanted) await this.open(true);
    this.options.changed();
  }

  async turn(on: boolean): Promise<void> {
    if (on) {
      this.options.apps.turn('online', true);
      await this.listen();
    } else {
      this.offline();
      this.options.apps.turn('online', false);
      this.store.startWithWindows = false;
      this.server.close();
    }
    this.options.changed();
  }

  /** "Go online". */
  async go(): Promise<void> {
    if (!this.options.apps.on('online') || this.public) return;
    if (!(await this.listen())) return void this.options.changed();
    await this.open(false);
  }

  private async open(wanted: boolean): Promise<void> {
    clearTimeout(this.retry);
    if (this.opening) return;
    this.opening = true;
    this.trouble = null;
    const turn = ++this.turnNo;
    this.options.changed();
    let got: { ok: true } | Trouble;
    try {
      const found = await this.options.funnel.find();
      if (turn !== this.turnNo) return;
      if (!('name' in found)) got = found;
      else if (!NAME.test(found.name)) got = { trouble: 'Tailscale gives no address for this computer.', link: null };
      else {
        // From here on only the owner's address is answered.
        this.public = found.name;
        this.signIn.forget();
        got = await this.options.funnel.open(this.server.port!, () => this.dropped(turn));
        if (turn !== this.turnNo) return this.options.funnel.close();
      }
    } catch (e) {
      this.options.failed(e);
      got = { trouble: 'Tailscale could not be asked.', link: null };
    } finally {
      if (turn === this.turnNo) this.opening = false;
    }
    if (turn !== this.turnNo) return;
    if ('ok' in got) this.store.wanted = true;
    else {
      this.public = null;
      this.options.funnel.close();
      this.trouble = got;
      // Was online before, or at the last start: tried again while the owner does not say otherwise.
      if (wanted) this.later(turn);
    }
    this.options.changed();
  }

  private later(turn: number): void {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      if (turn === this.turnNo && this.store.wanted && this.options.apps.on('online')) void this.open(true);
    }, this.options.again ?? AGAIN);
    this.retry.unref();
  }

  private dropped(turn: number): void {
    if (turn !== this.turnNo || this.opening) return;
    this.public = null;
    this.options.funnel.close();
    this.trouble = { trouble: 'Tailscale closed the address. Aven tries again shortly.', link: null };
    this.later(turn);
    this.options.changed();
  }

  private close(): void {
    this.turnNo += 1;
    this.opening = false;
    clearTimeout(this.retry);
    this.options.funnel.close();
    this.public = null;
    this.trouble = null;
    this.turnedAway = null;
    clearTimeout(this.telling);
    this.telling = undefined;
    this.signIn.forget();
  }

  /** "Go offline": the address closes, and every app's tokens end. */
  offline(): void {
    this.close();
    this.store.wanted = false;
    this.store.endAll();
    this.options.apps.forgetOnline();
    this.options.changed();
  }

  /** Aven quits: the address closes; the apps stay let in for the next time. */
  quit(): void {
    this.close();
    this.server.close();
  }

  /** While online, or trying to be: closing the window leaves Aven running. */
  keepsRunning(): boolean {
    return this.options.apps.on('online') && (this.public !== null || this.opening || this.store.wanted);
  }

  private status(): WebStatus {
    if (!this.options.apps.on('online')) return 'off';
    if (this.opening) return 'connecting';
    return this.public ? 'online' : 'offline';
  }

  web(): WebDoor {
    const status = this.status();
    const listening = this.server.port !== null && status !== 'off';
    return {
      status,
      address: status === 'online' ? this.signIn.resource : null,
      trouble: this.trouble?.trouble ?? null,
      link: this.trouble?.link ?? null,
      local: listening && !this.public ? this.signIn.resource : null,
      waiting: listening ? this.signIn.waiting() : [],
      code: listening ? this.signIn.code() : null,
      turnedAway: this.turnedAway,
      fetch: this.options.apps.fetches(),
      startWithWindows: this.store.startWithWindows,
      made: this.store.unused().map((m) => ({ id: m.id, name: m.name })),
    };
  }

  // ---- for the owner, in Settings -----------------------------------------------------------------

  async showCode(ref: string): Promise<string | null> {
    if (this.status() === 'off') return 'Switch “Online” on first.';
    return this.signIn.showCode(ref);
  }

  /** An id and secret for one app that cannot register itself; shown once. */
  makeClient(name: string): MadeClient | null {
    if (this.status() === 'off' || !name.trim()) return null;
    const made = this.store.make(appName(name));
    this.options.changed();
    return made;
  }
  removeClient(id: string): void {
    const signins = this.store.signins();
    this.store.unmake(id);
    this.signIn.forgetClient(id);
    for (const signin of signins) if (!this.store.signins().has(signin)) this.options.apps.disconnect(appId({ door: 'online', signin, name: '' })); // prettier-ignore
    this.options.changed();
  }

  disconnect(id: string): void {
    const signin = this.options.apps.disconnect(id);
    if (signin) this.store.end(signin, true);
    this.options.changed();
  }

  letFetch(on: boolean): void {
    this.options.apps.letFetch(on);
    this.options.changed();
  }

  startWithWindows(on: boolean): boolean {
    this.store.startWithWindows = on;
    this.options.changed();
    return this.store.startWithWindows;
  }
  get startsWithWindows(): boolean {
    return this.store.startWithWindows;
  }
}
