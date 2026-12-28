/* What the online door keeps, in `ai-online.json` beside the library: its port, the apps that were let in, and their
   tokens. Never a token or a secret itself, only its hash. Not in the library, so not in the Drive copy, a safety copy or
   "Everything"; nothing of it is logged. A file that cannot be read is taken as empty: then every app has to be let in
   again, which is the safe way round. */

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writeWhole } from '../../library/whole';

export const ACCESS_TIME = 3600_000;
export const REFRESH_TIME = 30 * 24 * 3600_000;
/** A renewing token may be sent again for so long after its first use. An app's servers renew side by side now and then,
    or the answer is lost on the way to them (this is a laptop): without it, every such time ends the sign-in and the
    owner must let the app in again. It opens nothing for long: of the tokens given for one, the first that is itself
    renewed ends the others, so if a stranger holds one of them, either they or the app is caught at the next renewing,
    and the sign-in ends. */
export const GRACE = 60_000;
/** So often a renewing token is changed within that time. */
export const GRACE_TIMES = 4;
/** So many apps may be let in at once; the longest unused goes first. */
export const SIGNINS_MOST = 30;
/** So many ids and secrets made in Settings may wait to be used. */
export const MADE_MOST = 5;

export const hashOf = (secret: string): string => createHash('sha256').update(secret, 'utf8').digest('hex');
/** 256 bits, in signs that stand in an address as they are. */
export const secretText = (): string => randomBytes(32).toString('base64url');

export interface Token {
  hash: string;
  until: number;
  /** The address of the door it was made for: it is good for no other. */
  resource: string;
  /** Renewing: when it was first used, and how often. 0: another one, given for the same token, was used instead. */
  usedAt?: number;
  times?: number;
  /** Renewing: the hash of the token it was given for. */
  after?: string;
}

export interface SignIn {
  id: string;
  client: string;
  /** The hash of the client's secret, if it has one. */
  secret?: string;
  madeAt: number;
  access: Token[];
  refresh: Token[];
}

/** An id and secret made in Settings for one app. */
export interface Made {
  id: string;
  name: string;
  secret: string;
  madeAt: number;
  /** Where it sends the owner back: fixed at the first yes. */
  redirect?: string;
}

/** An app that registered itself and was let in: kept so that it can ask again, without a token it gets nothing. */
export interface Known {
  id: string;
  name: string;
  redirects: string[];
  secret?: string;
}

interface Stored {
  port: number;
  /** "Go online" was pressed, and not "Go offline" since. */
  wanted: boolean;
  startWithWindows: boolean;
  made: Made[];
  known: Known[];
  signins: SignIn[];
}

const empty = (): Stored => ({ port: 0, wanted: false, startWithWindows: false, made: [], known: [], signins: [] });
/** As the first builds of this door wrote a spent one. */
const spent = (t: Token & { used?: boolean }): Token => (t.used && t.usedAt === undefined ? { ...t, usedAt: 0 } : t);
const isToken = (t: Token) => typeof t?.hash === 'string' && typeof t.until === 'number' && typeof t.resource === 'string'; // prettier-ignore

export class Store {
  private data: Stored;

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
  ) {
    this.data = this.read();
  }

  private read(): Stored {
    try {
      const d = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<Stored>;
      return {
        port: Number.isInteger(d.port) && d.port! > 1023 && d.port! < 65536 ? d.port! : 0,
        wanted: d.wanted === true,
        startWithWindows: d.startWithWindows === true,
        known: (Array.isArray(d.known) ? d.known : []).filter((k) => typeof k?.id === 'string' && Array.isArray(k.redirects)), // prettier-ignore
        made: (Array.isArray(d.made) ? d.made : []).filter((m) => typeof m?.id === 'string' && typeof m.secret === 'string'), // prettier-ignore
        signins: (Array.isArray(d.signins) ? d.signins : []).filter((s) => typeof s?.id === 'string' && Array.isArray(s.access) && Array.isArray(s.refresh) && s.access.every(isToken) && s.refresh.every(isToken)).map((s) => ({ ...s, refresh: s.refresh.map(spent) })), // prettier-ignore
      };
    } catch {
      return empty();
    }
  }

  private save(): void {
    const t = this.now();
    for (const s of this.data.signins) {
      s.access = s.access.filter((x) => x.until > t);
      // A used one is kept as long as it could be tried again, so that its second use is known for what it is.
      s.refresh = s.refresh.filter((x) => x.until > t);
    }
    this.data.signins = this.data.signins.filter((s) => s.refresh.some((x) => x.usedAt === undefined));
    writeWhole(this.file, new TextEncoder().encode(JSON.stringify(this.data)), 0o600);
  }

  get port(): number {
    return this.data.port;
  }
  set port(port: number) {
    this.data.port = port;
    this.save();
  }
  get wanted(): boolean {
    return this.data.wanted;
  }
  set wanted(on: boolean) {
    this.data.wanted = on;
    this.save();
  }
  get startWithWindows(): boolean {
    return this.data.startWithWindows;
  }
  set startWithWindows(on: boolean) {
    this.data.startWithWindows = on;
    this.save();
  }

  // ---- ids and secrets made in Settings -----------------------------------------------------------

  made(id: string): Made | undefined {
    return this.data.made.find((m) => m.id === id);
  }
  /** Its address to send back to, from its first yes on. */
  fix(id: string, redirect: string): void {
    const made = this.made(id);
    if (!made || made.redirect) return;
    made.redirect = redirect;
    this.save();
  }
  unused(): Made[] {
    return this.data.made.filter((m) => !this.data.signins.some((s) => s.client === m.id));
  }
  /** Answers the id and the secret, which is kept only as its hash and cannot be shown again. */
  make(name: string): { id: string; secret: string } {
    const id = `aven-${randomBytes(16).toString('hex')}`;
    const secret = secretText();
    const waiting = this.unused();
    while (waiting.length >= MADE_MOST) this.data.made.splice(this.data.made.indexOf(waiting.shift()!), 1);
    this.data.made.push({ id, name, secret: hashOf(secret), madeAt: this.now() });
    this.save();
    return { id, secret };
  }
  unmake(id: string): void {
    this.data.made = this.data.made.filter((m) => m.id !== id);
    this.data.signins = this.data.signins.filter((s) => s.client !== id);
    this.save();
  }

  // ---- apps that registered themselves and were let in --------------------------------------------

  known(id: string): Known | undefined {
    return this.data.known.find((k) => k.id === id);
  }
  know(client: Known): void {
    this.data.known = [...this.data.known.filter((k) => k.id !== client.id), client].slice(-SIGNINS_MOST);
    this.save();
  }
  private forgetClient(id: string): void {
    this.data.known = this.data.known.filter((k) => k.id !== id);
  }

  // ---- sign-ins and their tokens ------------------------------------------------------------------

  signins(): ReadonlySet<string> {
    return new Set(this.data.signins.map((s) => s.id));
  }
  private issue(signin: SignIn, resource: string, after?: string): { access: string; refresh: string } {
    const access = secretText();
    const refresh = secretText();
    signin.access.push({ hash: hashOf(access), until: this.now() + ACCESS_TIME, resource });
    signin.refresh.push({ hash: hashOf(refresh), until: this.now() + REFRESH_TIME, resource, ...(after ? { after } : {}) }); // prettier-ignore
    return { access, refresh };
  }

  /** A new sign-in, after the owner's yes. `dropped`: those that had to make room. */
  signIn(
    client: string,
    secret: string | undefined,
    resource: string,
  ): { id: string; access: string; refresh: string; dropped: string[] } {
    const signin: SignIn = {
      id: randomBytes(16).toString('hex'),
      client,
      ...(secret ? { secret } : {}),
      madeAt: this.now(),
      access: [],
      refresh: [],
    };
    const tokens = this.issue(signin, resource);
    this.data.signins.push(signin);
    const dropped: string[] = [];
    while (this.data.signins.length > SIGNINS_MOST) {
      // The one whose tokens were renewed longest ago.
      const oldest = [...this.data.signins].sort((a, b) => (a.refresh.at(-1)?.until ?? 0) - (b.refresh.at(-1)?.until ?? 0))[0]!; // prettier-ignore
      this.data.signins.splice(this.data.signins.indexOf(oldest), 1);
      dropped.push(oldest.id);
    }
    this.save();
    return { id: signin.id, ...tokens, dropped };
  }

  /** The sign-in a token for this door belongs to; null: it is not good. */
  access(token: string, resource: string): string | null {
    const hash = hashOf(token);
    const t = this.now();
    for (const s of this.data.signins)
      if (s.access.some((x) => x.hash === hash && x.until > t && x.resource === resource)) return s.id;
    return null;
  }

  /** The sign-in a renewing token belongs to, used or not, and the token. */
  renewal(token: string): { signin: SignIn; token: Token } | null {
    const hash = hashOf(token);
    for (const signin of this.data.signins) {
      const found = signin.refresh.find((x) => x.hash === hash);
      if (found) return { signin, token: found };
    }
    return null;
  }
  /** The token is spent; new ones in its place. Null: it was spent before, and its grace is over. */
  renew(signin: SignIn, token: Token): { access: string; refresh: string } | null {
    const t = this.now();
    const children = signin.refresh.filter((x) => x.after === token.hash);
    if (token.usedAt !== undefined) {
      const inTime = token.usedAt > 0 && t - token.usedAt <= GRACE && (token.times ?? 1) < GRACE_TIMES;
      if (!inTime || children.some((x) => x.usedAt !== undefined)) return null;
      token.times = (token.times ?? 1) + 1;
    } else {
      token.usedAt = t;
      token.times = 1;
      // The app goes on with this one: the others given for the same token are nobody's now.
      if (token.after) for (const x of signin.refresh) if (x !== token && x.after === token.after) x.usedAt ??= 0;
    }
    const tokens = this.issue(signin, token.resource, token.hash);
    this.save();
    return tokens;
  }

  /** A sign-in is over. `forget`: the owner disconnected it, and the app is not known any more either. */
  end(signin: string, forget = false): void {
    const gone = this.data.signins.find((s) => s.id === signin);
    this.data.signins = this.data.signins.filter((s) => s !== gone);
    if (forget && gone && !this.data.signins.some((s) => s.client === gone.client)) this.forgetClient(gone.client);
    this.save();
  }
  /** Every token ends. Who was registered stays known: it has to be let in again. */
  endAll(): void {
    this.data.signins = [];
    this.save();
  }
}
