/* npm run test:app: Aven closed in the first instants after its window comes, before the page listens. It closes, and
   asks nobody whether to: nothing can have been typed yet. */
import electronPath from 'electron';
import { _electron } from 'playwright-core';
import { clean, scratch } from './app.mjs';

let bad = 0;
const linux = process.platform === 'linux' ? ['--no-sandbox'] : [];
const seen = [];
for (const wait of [0, 0, 0, 20, 60, 120, 250, 400]) {
  const profile = scratch();
  const app = await _electron.launch({ executablePath: electronPath, args: ['.', ...linux], env: { ...process.env, AVEN_PROFILE: profile } }); // prettier-ignore
  const gone = new Promise((done) => app.once('close', () => done(true)));
  const how = await app
    .evaluate(async ({ app: aven, BrowserWindow, dialog }, ms) => {
      globalThis.questions = [];
      dialog.showMessageBox = async (_win, { message }) => {
        globalThis.questions.push(message);
        return { response: 1 };
      };
      const win = BrowserWindow.getAllWindows()[0] ?? (await new Promise((done) => aven.once('browser-window-created', (_e, w) => done(w)))); // prettier-ignore
      await new Promise((done) => setTimeout(done, ms));
      const loading = win.isDestroyed() ? 'gone' : win.webContents.isLoadingMainFrame();
      const began = Date.now();
      const closed = new Promise((done) => win.once('closed', done));
      win.close();
      await Promise.race([closed, new Promise((done) => setTimeout(done, 6000))]);
      return { loading, ms: Date.now() - began, questions: globalThis.questions };
    }, wait)
    .catch((e) => ({ loading: 'gone before it could be asked', ms: 0, questions: [], why: String(e).slice(0, 80) }));
  const ended = await Promise.race([gone, new Promise((done) => setTimeout(() => done(false), 6000))]);
  if (!ended) await app.close().catch(() => undefined);
  seen.push(`${wait}: ${how.ms} ms${how.loading === true ? ', still loading' : ''}`);
  if (how.questions.length || how.ms > 3500 || !ended) {
    bad += 1;
    process.stdout.write(`BAD  closed ${wait} ms after its window came  ${JSON.stringify(how)} ${ended}\n`);
  }
  clean(profile);
}
process.stdout.write(`${bad ? 'BAD ' : 'ok  '} closed at once, it closes and asks nobody (${seen.join('; ')})\n`);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
