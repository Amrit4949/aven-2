/* npm run test:app, third part: a first start on a new folder, with a picture whose words are read, asks the
   internet for nothing. The reader itself is shut off from the network (src/main/ocr); `slides.mjs` tries it.
   Then a start with a key of the helper kept, its box opened and its Settings looked at, and nothing pressed that
   says it asks: not one address, not even that of the small server here that stands for Google. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { startAi } from '../fixtures/aiServer.mjs';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { slideNote, SLIDES } from './slideKit.mjs';

const profile = scratch();
const log = path.join(profile, 'net.json');
const ai = await startAi();
process.env.AVEN_AI_URL = ai.url;
if (process.platform !== 'win32') process.env.AVEN_TEST_LOCK = '1';
const addresses = () => [
  ...new Set([...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1])),
];
const { app, page } = await startApp(profile, { args: [`--log-net-log=${log}`] });
const { file } = await slideNote(app, page, SLIDES.both, 'A slide');
const read = await until(() => ask(profile, 'SELECT readAt FROM files WHERE id = ?', file)[0]?.readAt > 0, 90_000);
await page.waitForTimeout(6000);
await app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const asked = addresses();

// ---- with a key kept and nothing pressed ----
const made = `made-up-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const keep = await startApp(profile);
const kept = await keep.page.evaluate((key) => window.aven.ask('ai.keep', [key]), made);
await keep.page.evaluate(() => window.aven.call('saveSetting', ['ai', { on: true, model: 'models/test-fast' }]));
await keep.app.close();
const second = await startApp(profile, { args: [`--log-net-log=${log}`] });
await second.page.keyboard.press('Control+k');
await second.page.locator('.palette input').fill('A slide');
await second.page.locator('.palette-row', { hasText: 'A slide' }).first().click();
await second.page.waitForTimeout(600);
await second.page.keyboard.press('Control+j');
const box = await second.page.locator('.helper-box').waitFor().then(() => true, () => false); // prettier-ignore
await second.page.waitForTimeout(1000);
await second.page.keyboard.press('Escape');
await second.page.keyboard.press('Control+,');
await second.page.locator('.set-groups .side-row', { hasText: 'AI helper' }).click();
await second.page.waitForTimeout(3000);
await second.app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const idle = [...addresses(), ...ai.requests.map((r) => r.url)];
await ai.close();
clean(profile);
process.stdout.write(
  kept === 'kept' && box && !idle.length
    ? 'ok   with a key kept and nothing pressed that asks, no address is asked for\n'
    : `BAD  kept: ${kept}, box: ${box}, asked for ${idle.join('  ')}\n`,
);
process.stdout.write(read ? 'ok   a picture is read\n' : 'BAD  the picture was not read\n');
process.stdout.write(
  asked.length
    ? `BAD  the app asked for ${asked.join('  ')}\n`
    : 'ok   the app asks the internet for nothing when it starts and reads a picture\n',
);
process.exit(asked.length || !read || kept !== 'kept' || !box || idle.length ? 1 : 0);
