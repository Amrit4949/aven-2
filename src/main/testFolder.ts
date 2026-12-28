/* Tests, and only tests, point Aven at a folder of their own with AVEN_PROFILE; the other stand-ins of tests
   (AVEN_WEB_URL, AVEN_TAILSCALE and the rest) count only together with it. */

import { realpathSync } from 'node:fs';
import path from 'node:path';

const trueName = (folder: string): string => {
  const full = path.resolve(folder);
  let real = full;
  try {
    real = realpathSync.native(full);
  } catch {
    // Not there yet, so nothing of anybody's lies in it.
  }
  return process.platform === 'win32' ? real.toLowerCase() : real;
};

/** The test's folder, or null. Named as a test's folder, the owner's own one is no test's: then every stand-in is put
    away, so that none can ever count for the owner's notes, whoever set it. */
export function testFolder(env: NodeJS.ProcessEnv, own: string): string | null {
  if (!env.AVEN_PROFILE) return null;
  if (trueName(env.AVEN_PROFILE) !== trueName(own)) return path.resolve(env.AVEN_PROFILE);
  for (const name of Object.keys(env)) if (/^AVEN_/i.test(name)) delete env[name];
  return null;
}

/** Where `npm run dev` serves the window from. What stands there gets the bridge to the notes, so it counts only with a
    test's folder, as every stand-in does. */
export const devAddress = (env: NodeJS.ProcessEnv): string | null =>
  env.AVEN_PROFILE && env.AVEN_DEV_URL ? env.AVEN_DEV_URL : null;
