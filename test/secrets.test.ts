/* Where keys are kept: locked or not at all, and never in the file as they are. */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computerLocker, Secrets, testLocker, type SafeStorage } from '../src/main/secrets';

const made: string[] = [];
const file = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'aven-key-'));
  made.push(dir);
  return path.join(dir, 'secrets.json');
};
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A made-up value, new at each run: nothing in the project may look like a key. */
const value = () => `made-up-${Math.random().toString(36).slice(2)}-${Date.now()}`;

/** Stands for Electron's own. `backend` is what Linux says it locks with. */
function safe(backend = 'gnome_libsecret', begins = 'v11', again = false): SafeStorage {
  return {
    isAsyncEncryptionAvailable: () => Promise.resolve(true),
    encryptStringAsync: (text) => Promise.resolve(Buffer.from(begins + Buffer.from(text).reverse().toString('hex'))),
    decryptStringAsync: (locked) =>
      Promise.resolve({
        result: Buffer.from(locked.subarray(3).toString(), 'hex').reverse().toString(),
        shouldReEncrypt: again,
      }),
    getSelectedStorageBackend: () => backend,
  };
}

describe('secrets', () => {
  it('keeps a value locked, gives it back to the main process and forgets it', async () => {
    const at = file();
    const key = value();
    const secrets = new Secrets(at, testLocker());
    expect(secrets.has('gemini')).toBe(false);
    expect(await secrets.take('gemini')).toBeNull();
    expect(await secrets.keep('gemini', key)).toBe(true);
    const held = readFileSync(at, 'utf8');
    expect(held).not.toContain(key);
    expect(held).not.toContain(Buffer.from(key).toString('base64'));
    expect(secrets.has('gemini')).toBe(true);
    expect(await new Secrets(at, testLocker()).take('gemini')).toBe(key);
    await secrets.forget('gemini');
    expect(secrets.has('gemini')).toBe(false);
    expect(await secrets.take('gemini')).toBeNull();
  });

  it('keeps nothing where Linux has no key ring', async () => {
    for (const locker of [
      computerLocker(safe('basic_text', 'v10'), 'linux'),
      computerLocker(safe('unknown', 'v11'), 'linux'),
      // It names a key ring and yet locks with the password of its own code.
      computerLocker(safe('gnome_libsecret', 'v10'), 'linux'),
    ]) {
      const at = file();
      expect(await new Secrets(at, locker).keep('gemini', value())).toBe(false);
      expect(existsSync(at)).toBe(false);
    }
  });

  it('locks with a key ring on Linux, and on Windows with whatever Windows gives', async () => {
    const ring = file();
    expect(await new Secrets(ring, computerLocker(safe(), 'linux')).keep('gemini', 'abc')).toBe(true);
    const windows = file();
    expect(await new Secrets(windows, computerLocker(safe('basic_text', 'v10'), 'win32')).keep('gemini', 'abc')).toBe(
      true,
    );
  });

  it('keeps nothing when the computer says it cannot lock', async () => {
    const none = { ...safe(), isAsyncEncryptionAvailable: () => Promise.resolve(false) };
    const at = file();
    expect(await new Secrets(at, computerLocker(none, 'win32')).keep('gemini', value())).toBe(false);
    expect(existsSync(at)).toBe(false);
  });

  it('locks anew when the computer asks for it', async () => {
    const at = file();
    const key = value();
    await new Secrets(at, computerLocker(safe(), 'win32')).keep('gemini', key);
    const before = readFileSync(at, 'utf8');
    const newer = computerLocker(safe('', 'v12', true), 'win32');
    expect(await new Secrets(at, newer).take('gemini')).toBe(key);
    expect(readFileSync(at, 'utf8')).not.toBe(before);
    expect(readFileSync(at, 'utf8')).not.toContain(key);
  });

  it('gives nothing for a file it cannot open or cannot read', async () => {
    const at = file();
    await new Secrets(at, testLocker()).keep('gemini', value());
    writeFileSync(at, JSON.stringify({ gemini: Buffer.from('from another computer').toString('base64') }));
    const secrets = new Secrets(at, testLocker());
    expect(secrets.has('gemini')).toBe(true);
    expect(await secrets.take('gemini')).toBeNull();
    writeFileSync(at, '{not json');
    expect(secrets.has('gemini')).toBe(false);
  });

  it('stays forgotten when forgetting comes while a value is being locked', async () => {
    const at = file();
    const slow = testLocker();
    const lock = slow.lock;
    slow.lock = async (text) => {
      await new Promise((r) => setTimeout(r, 20));
      return lock(text);
    };
    const secrets = new Secrets(at, slow);
    const kept = secrets.keep('gemini', value());
    const gone = secrets.forget('gemini');
    await Promise.all([kept, gone]);
    expect(secrets.has('gemini')).toBe(false);
  });
});
