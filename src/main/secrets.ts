/* Keys and passwords, and nothing else: `userData/secrets.json`, outside the library, so that no safety copy, Drive
   copy or export ever holds one. Each is locked by the computer to the person who uses it. Where the computer cannot
   really lock, nothing is kept: never plain text, and never a store that only looks locked.

   A value that came in here is never handed to the window, a log or an error. */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { writeWhole } from './library/whole';

/** Locks and opens. `can` says whether what is locked can be opened by this person on this computer only. */
export interface Locker {
  can: () => Promise<boolean>;
  lock: (text: string) => Promise<Buffer>;
  /** `again`: it should be locked anew, with a newer key of the computer. */
  open: (locked: Buffer) => Promise<{ text: string; again: boolean }>;
}

/** As much of Electron's `safeStorage` as is used. The older calls without "Async" are being given up. */
export interface SafeStorage {
  isAsyncEncryptionAvailable: () => Promise<boolean>;
  encryptStringAsync: (text: string) => Promise<Buffer>;
  decryptStringAsync: (locked: Buffer) => Promise<{ result: string; shouldReEncrypt: boolean }>;
  getSelectedStorageBackend?: () => string;
}

/** On Linux without a key ring Electron still says it can encrypt, with a password that stands in its own code. */
const RINGS = ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'];
/** How what was locked with that password begins. */
const NO_RING = 'v10';

export function computerLocker(safe: SafeStorage, platform: NodeJS.Platform): Locker {
  const linux = platform === 'linux';
  const can = async () =>
    (!linux || RINGS.includes(safe.getSelectedStorageBackend?.() ?? '')) && (await safe.isAsyncEncryptionAvailable());
  return {
    can,
    lock: async (text) => {
      const locked = await safe.encryptStringAsync(text);
      if (linux && locked.subarray(0, NO_RING.length).toString() === NO_RING) throw new Error('No key ring');
      return locked;
    },
    open: async (locked) => {
      const { result, shouldReEncrypt } = await safe.decryptStringAsync(locked);
      return { text: result, again: shouldReEncrypt };
    },
  };
}

/** For the app tests on Linux, which has no key ring there: it counts only together with `AVEN_PROFILE`, and never
    on Windows, whose own lock the tests there use. */
export function testLocker(): Locker {
  const key = createHash('sha256').update('a test key of Aven, used by its tests only').digest();
  return {
    can: () => Promise.resolve(true),
    lock: (text) => {
      const iv = randomBytes(12);
      const made = createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([made.update(text, 'utf8'), made.final()]);
      return Promise.resolve(Buffer.concat([iv, made.getAuthTag(), body]));
    },
    open: (locked) => {
      const made = createDecipheriv('aes-256-gcm', key, locked.subarray(0, 12));
      made.setAuthTag(locked.subarray(12, 28));
      const text = Buffer.concat([made.update(locked.subarray(28)), made.final()]).toString('utf8');
      return Promise.resolve({ text, again: false });
    },
  };
}

export class Secrets {
  /** One change after another: a key that is forgotten while another is being locked stays forgotten. */
  private turn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly locker: Locker,
  ) {}

  private read(): Record<string, string> {
    try {
      const all = JSON.parse(readFileSync(this.file, 'utf8')) as unknown;
      if (typeof all !== 'object' || all === null) return {};
      return Object.fromEntries(Object.entries(all).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    } catch {
      return {}; // none yet, or damaged: the key is put in again
    }
  }
  private write(all: Record<string, string>): void {
    writeWhole(this.file, JSON.stringify(all));
  }
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.turn.then(work, work);
    this.turn = done.catch(() => undefined);
    return done;
  }

  has(name: string): boolean {
    return Object.hasOwn(this.read(), name);
  }

  can(): Promise<boolean> {
    return this.locker.can().catch(() => false);
  }

  /** False: it could not be locked, and nothing was kept. */
  keep(name: string, value: string): Promise<boolean> {
    return this.inTurn(async () => {
      if (!(await this.can())) return false;
      let locked: Buffer;
      try {
        locked = await this.locker.lock(value);
      } catch {
        return false;
      }
      this.write({ ...this.read(), [name]: locked.toString('base64') });
      return true;
    });
  }

  /** Null: there is none, or it cannot be opened here, as one from another computer cannot. */
  take(name: string): Promise<string | null> {
    return this.inTurn(async () => {
      const held = this.read()[name];
      if (held === undefined || !(await this.can())) return null;
      let opened: { text: string; again: boolean };
      try {
        opened = await this.locker.open(Buffer.from(held, 'base64'));
      } catch {
        return null;
      }
      if (opened.again) {
        try {
          const locked = await this.locker.lock(opened.text);
          this.write({ ...this.read(), [name]: locked.toString('base64') });
        } catch {
          // It opens as it is. It is locked anew another time.
        }
      }
      return opened.text;
    });
  }

  forget(name: string): Promise<void> {
    return this.inTurn(() => {
      const all = this.read();
      if (Object.hasOwn(all, name)) {
        delete all[name];
        this.write(all);
      }
      return Promise.resolve();
    });
  }
}
