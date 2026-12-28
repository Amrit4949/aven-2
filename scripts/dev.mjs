/* npm run dev: the window reloads by itself as you save; the app restarts when the main process changes. */
import { spawn } from 'node:child_process';
import { cp, mkdir } from 'node:fs/promises';
import electron from 'electron';
import { build, createServer } from 'vite';
import { aiFiles } from './ai.mjs';
import { oldPage, printPage, readPage, parts, reader, readerFiles } from './build.mjs';

const server = await (await createServer()).listen();
const url = server.resolvedUrls.local[0];
let child = null;
const start = () => {
  child?.removeAllListeners('exit');
  child?.kill();
  child = spawn(electron, ['.', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { AVEN_PROFILE: 'dev-profile', ...process.env, AVEN_DEV_URL: url },
  });
  child.on('exit', () => process.exit());
};
await readerFiles();
await aiFiles();
await mkdir('dist/main', { recursive: true });
await cp('build/icon.png', 'dist/main/icon.png');
await Promise.all([build(oldPage), build(printPage), build(readPage), build(reader), ...parts.map((p) => build(p))]);
start();
for (const p of parts) {
  const w = await build({ ...p, build: { ...p.build, watch: {} } });
  let first = true;
  w.on('event', (e) => {
    if (e.code === 'END') {
      if (first) first = false;
      else start();
    }
  });
}
