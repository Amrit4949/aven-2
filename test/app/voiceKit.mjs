/* What the tests of recording share. Every sound is Chromium's own made-up one: no test listens to a microphone. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { until } from './app.mjs';
import { ask } from './library.mjs';

export const FAKE_SOUND = '--use-fake-device-for-media-stream';

/** Every sound track a page was given, so that a test can say whether one is still live: while one is, Windows shows
    its microphone sign. Put in again after each start. */
export const watchTracks = (page) =>
  page.evaluate(() => {
    window.tracks = [];
    const given = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (what) => {
      const stream = await given(what);
      window.tracks.push(...stream.getTracks());
      return stream;
    };
  });
export const live = (page) => page.evaluate(() => window.tracks.filter((t) => t.readyState === 'live').length);

/** Insert, Recording: as the person does it. Ends once the strip is there. */
export async function record(page) {
  await page.click('.toolbar > button:has-text("Insert")');
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Recording$/ }).click();
  const stop = page.locator('.voice-strip').getByRole('button', { name: 'Stop', exact: true });
  await stop.waitFor().catch(async (late) => {
    const said = await page.locator('.voice').allTextContents();
    throw new Error(`no strip came: ${said.join(' ')} (${late.message.split('\n')[0]})`);
  });
  // Greyed until the microphone is open.
  await until(async () => (await stop.count()) === 1 && (await stop.isEnabled()));
}
export const press = (page, name) => page.locator('.voice').getByRole('button', { name, exact: true }).click();
/** Stop, and wait until the strip has gone and the note is saved. */
export async function stop(page) {
  await press(page, 'Stop');
  await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 30_000 });
  await page.waitForTimeout(300);
}

/** The part files that lie beside the library. */
export const parts = (profile) => {
  const folder = path.join(profile, 'Recording');
  return existsSync(folder) ? readdirSync(folder).sort() : [];
};
export const partBytes = (profile) =>
  parts(profile)
    .filter((n) => n.endsWith('.webm'))
    .reduce((sum, n) => sum + statSync(path.join(profile, 'Recording', n)).size, 0);

export const recordingsIn = (node) => [
  ...(node.type === 'recording' ? [node] : []),
  ...(node.content ?? []).flatMap(recordingsIn),
];
/** The words of a note with each recording shown as ●, one line for each block. */
export const shape = (node) =>
  node.type === 'text'
    ? node.text
    : node.type === 'recording'
      ? '●'
      : (node.content ?? []).map(shape).join(node.content?.some((c) => c.type !== 'text' && c.type !== 'recording') ? '/' : ''); // prettier-ignore

/** The file of a recording in the library, or null. */
export function fileOf(profile, id) {
  const [row] = ask(profile, 'SELECT kind, name, mime, size, seconds FROM files WHERE id = ?', id);
  if (!row) return null;
  const file = path.join(profile, 'Library', 'files', id.slice(0, 2), `${id}.webm`);
  return existsSync(file) ? { ...row, path: file, bytes: readFileSync(file) } : null;
}

/** Seconds the player of the `n`th recording shows: [where it is, how long it is]. */
export async function times(page, n = 0) {
  const text = await page.locator('.note .rec-time').nth(n).textContent();
  return text.split(' / ').map((t) => t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0));
}
/** Moves the line of a player to this share of the whole, as a press on it does. */
export const jump = (page, share, n = 0) =>
  page
    .locator('.note .rec-line')
    .nth(n)
    .evaluate((line, share) => {
      line.value = String(Number(line.max) * share);
      line.dispatchEvent(new Event('input', { bubbles: true }));
    }, share);
