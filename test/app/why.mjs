/* Says why, when a step of an app test runs out of time: an app test once got stuck on GitHub and
   left nothing to read. This only looks and reports. The step does not wait longer and is not tried again. */
import os from 'node:os';

const running = new Set();

/** Every app a test starts is named here, so that a report can look into it. */
export function watch(app, page) {
  const one = { app, page, since: Date.now() };
  running.add(one);
  app.on('close', () => running.delete(one));
}

/** An answer, or words saying that none came: an app that hangs must not hang the report too. */
async function soon(answer) {
  let timer;
  const none = new Promise((done) => {
    timer = setTimeout(done, 3000, 'no answer within 3 s');
  });
  try {
    return await Promise.race([answer, none]);
  } catch (e) {
    return `could not be asked: ${String(e.message).split('\n')[0]}`;
  } finally {
    clearTimeout(timer);
  }
}

export async function sayWhy(what) {
  const lines = [`TIMED OUT: ${what}`];
  for (const { app, page, since } of running) {
    const windows = await soon(
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .map((w) => `visible ${w.isVisible()}, minimized ${w.isMinimized()}, focused ${w.isFocused()}`)
          .join('; '),
      ),
    );
    const state = await soon(page.evaluate(() => document.visibilityState));
    const frames = await soon(
      page.evaluate(
        () =>
          new Promise((done) => {
            let n = 0;
            let over = false;
            const count = () => {
              if (over) return;
              n += 1;
              requestAnimationFrame(count);
            };
            requestAnimationFrame(count);
            setTimeout(() => {
              over = true;
              done(n);
            }, 1000);
          }),
      ),
    );
    lines.push(
      `  window: ${windows || 'none'}`,
      `  document.visibilityState: ${state}`,
      `  frames from requestAnimationFrame in one second: ${frames}`,
      `  time since the app started: ${((Date.now() - since) / 1000).toFixed(1)} s`,
    );
  }
  if (!running.size) lines.push('  no app is running');
  const load = os.loadavg().map((n) => n.toFixed(2));
  const note = process.platform === 'win32' ? ' (Windows does not count a load: always 0)' : '';
  lines.push(`  load: ${load.join(' ')} on ${os.cpus().length} processors${note}`);
  process.stdout.write(`${lines.join('\n')}\n`);
}

/* An action of Playwright that runs out of time throws, and nothing in the tests catches it. It ends
   here: the report first, then the end of the test, as red as before. */
process.on('uncaughtException', async (e) => {
  process.stdout.write(`\n${e?.stack ?? e}\n`);
  if (e?.name === 'TimeoutError') await sayWhy(String(e.message).split('\n')[0]);
  process.exit(1);
});
