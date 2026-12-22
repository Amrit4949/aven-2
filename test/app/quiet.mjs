/* npm run test:app, third part: a first start on a new folder asks the internet for nothing. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp } from './app.mjs';

const profile = scratch();
const log = path.join(profile, 'net.json');
const { app, page } = await startApp(profile, { args: [`--log-net-log=${log}`] });
await page.waitForTimeout(6000);
await app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const asked = [
  ...new Set([...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1])),
];
clean(profile);
process.stdout.write(
  asked.length
    ? `BAD  the app asked for ${asked.join('  ')}\n`
    : 'ok   the app asks the internet for nothing when it starts\n',
);
process.exit(asked.length ? 1 : 0);
