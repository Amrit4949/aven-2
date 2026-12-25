/* npm run test:app, third part: a first start on a new folder, with a picture whose words are read, asks the
   internet for nothing. The reader itself is shut off from the network (src/main/ocr); `slides.mjs` tries it. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { slideNote, SLIDES } from './slideKit.mjs';

const profile = scratch();
const log = path.join(profile, 'net.json');
const { app, page } = await startApp(profile, { args: [`--log-net-log=${log}`] });
const { file } = await slideNote(app, page, SLIDES.both, 'A slide');
const read = await until(() => ask(profile, 'SELECT readAt FROM files WHERE id = ?', file)[0]?.readAt > 0, 90_000);
await page.waitForTimeout(6000);
await app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const asked = [
  ...new Set([...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1])),
];
clean(profile);
process.stdout.write(read ? 'ok   a picture is read\n' : 'BAD  the picture was not read\n');
process.stdout.write(
  asked.length
    ? `BAD  the app asked for ${asked.join('  ')}\n`
    : 'ok   the app asks the internet for nothing when it starts and reads a picture\n',
);
process.exit(asked.length || !read ? 1 : 0);
