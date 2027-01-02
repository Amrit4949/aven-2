/* Every control, once more (docs/screens.md): `node test/app/controls.mjs look` opens each screen, menu and dialog at
   1366, 1093 and 683 px, at 100, 125 and 150 per cent, and in White, Paper and Dark, and says what is off the window,
   covered, nameless, without a tip or too faint; pictures of them go into look/controls/. `... press` reaches every
   control by Tab and the arrows, and presses each by the mouse and by Enter: something must come of it.
   Windows' own scale is stood for by Chromium's `--force-device-scale-factor`, which draws as at that setting: the
   widths are CSS pixels, so a window of 1366 px at 150 per cent is 2049 of the screen's.
   With AVEN_PROGRAM naming the installed Aven it is that one. Words and notes are made up. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { startAi } from '../fixtures/aiServer.mjs';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { audit, CONTROLS, faint, number, print, unreached } from './controlsKit.mjs';
import { SCREENS } from './controlsScreens.mjs';
import { madeKey } from './helperKit.mjs';

const mode = process.argv[2] === 'press' ? 'press' : 'look';
const only = process.argv[3] ? new RegExp(process.argv[3]) : null;
const out = path.resolve('look', 'controls');
mkdirSync(out, { recursive: true });
const program = process.env.AVEN_PROGRAM || undefined;
let bad = 0;
const say = (line) => process.stdout.write(`${line}\n`);
const report = (ok, line) => {
  if (!ok) bad += 1;
  say(`${ok ? 'ok  ' : 'BAD '} ${line}`);
};

// The stand-ins: Google, Tailscale, a site with a picture, the old Aven, and a folder to bring in.
const ai = await startAi();
const site = createServer((_q, a) => {
  a.writeHead(404);
  a.end();
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
const stands = scratch();
const tailscale = path.join(stands, 'tailscale.json');
writeFileSync(tailscale, '{}');
const given = path.join(stands, 'to bring in');
mkdirSync(given);
writeFileSync(path.join(given, 'A made-up note about federalism.md'), '# Federalism\n\nWords to bring in.');
const drives = path.join(stands, 'drives');
mkdirSync(path.join(drives, 'My Drive'), { recursive: true });
Object.assign(process.env, {
  AVEN_AI_URL: ai.url,
  AVEN_TAILSCALE: path.resolve('test/fixtures/fakeTailscale.mjs'),
  FAKE_TAILSCALE: tailscale,
  AVEN_WEB_URL: `http://127.0.0.1:${site.address().port}`,
  AVEN_DRIVES: drives,
});
if (process.platform !== 'win32') process.env.AVEN_TEST_LOCK = '1';
await import('./standIn.mjs'); // the old Aven's folder, AVEN_OLD

/** Aven on a fresh library of made-up notes, with a picture, a drawing, a recording, a note in the trash and a key. */
async function begin(scale) {
  const profile = scratch();
  fill(profile);
  const { app, page } = await startApp(profile, {
    scale,
    size: [1366, 768],
    args: ['--use-fake-device-for-media-stream'],
    program,
  });
  await app.evaluate(({ dialog, shell, app: a }, folder) => {
    globalThis.calls = [];
    const said = (what) => {
      globalThis.calls.push(what);
      return { canceled: true, filePaths: [], filePath: '', response: 0 };
    };
    dialog.showSaveDialog = async () => said('save');
    dialog.showMessageBox = async () => said('message');
    dialog.showOpenDialog = async (...args) => {
      const asked = args.at(-1);
      if (asked.title === 'Choose a folder to bring in') {
        globalThis.calls.push('folder');
        return { canceled: false, filePaths: [folder] };
      }
      return said('open');
    };
    shell.openPath = async () => {
      said('path');
      return '';
    };
    shell.openExternal = async () => void said('external');
    shell.showItemInFolder = () => void said('show');
    a.setPath('downloads', folder);
  }, given);
  await setUp(page, `http://127.0.0.1:${site.address().port}`);
  return { app, page, profile };
}

async function setUp(page, web) {
  await page.evaluate(
    async ([key, site]) => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const g = canvas.getContext('2d');
      g.fillStyle = '#7aa7d9';
      g.fillRect(0, 0, 640, 360);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      const map = await window.aven.ask('file.add', [new Uint8Array(await blob.arrayBuffer()), 'chart.png']);
      const p = (...content) => ({ type: 'paragraph', content });
      const t = (text) => ({ type: 'text', text });
      // Pictures still on the web point at the stand-in on this computer: "Get it" is pressed, and asks nobody else.
      const web = (name) => ({ type: 'picture', attrs: { id: null, src: `${site}/${name}` } });
      const note = (title, content) => window.aven.call('createNote', [{ title, doc: { type: 'doc', content } }]);
      await note('Rainfall and the budget', [
        p(t('The chart shows the rise over six years.')),
        p({ type: 'picture', attrs: { id: map.id, width: 60, caption: 'Rainfall, 2019 to 2024' } }),
        p(web('a.png'), t(' A button, '), web('b.png')),
      ]);
      const ink = [{ tool: 'pen', size: 2, color: 'blue', pts: 'oAbQD3hQAlACUAJQAlA' }];
      const link = { type: 'link', attrs: { href: 'https://example.org/a-made-up-page' } };
      await note('A made-up address', [p({ type: 'text', text: 'A made-up address', marks: [link] })]);
      const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
      await note('A list of contents', [
        { type: 'contents', attrs: { look: 'folds' } },
        h(1, 'Rivers'),
        p(t('The rivers.')),
        h(2, 'The Ganga'),
        p(t('The longest.')),
      ]);
      // A video made here from a drawn canvas, and beside it a file that only says it is one.
      const drawn = document.createElement('canvas');
      [drawn.width, drawn.height] = [320, 180];
      const pen = drawn.getContext('2d');
      const draw = () => {
        pen.fillStyle = '#2b5f8a';
        pen.fillRect(0, 0, 320, 180);
      };
      draw();
      const recorder = new MediaRecorder(drawn.captureStream(10), { mimeType: 'video/webm' });
      const parts = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      const ended = new Promise((done) => (recorder.onstop = done));
      const timer = setInterval(draw, 100);
      recorder.start(200);
      await new Promise((done) => setTimeout(done, 1500));
      recorder.stop();
      await ended;
      clearInterval(timer);
      const add = async (data, name) =>
        (await window.aven.ask('file.add', [new Uint8Array(await new Blob(data).arrayBuffer()), name])).id;
      const video = (id, name) => ({ type: 'video', attrs: { id, name, width: 80 } });
      await note('A class to watch', [
        p(video(await add(parts, 'Class.webm'), 'Class.webm')),
        p(video(await add(['words'], 'Not a video.mp4'), 'Not a video.mp4')),
      ]);
      const cell = (words) => ({ type: 'tableCell', content: [p(t(words))] });
      const row = { type: 'tableRow', content: ['one', 'two', 'three'].map(cell) };
      await note('A wide table', [{ type: 'table', attrs: { width: 250, wide: true }, content: [row, row] }]);
      // The newest stands open behind the other screens. In a table Tab goes from cell to cell, so that is not one.
      await note('A map of rivers', [
        p(t('The rivers.')),
        { type: 'drawing', attrs: { height: 320, paper: 'ruled', ink } },
        { type: 'paragraph' },
      ]);
      const gone = await note('An old list of books', [p(t('Put in the trash for this walk.'))]);
      await window.aven.call('trash', [[gone.id]]);
      await window.aven.ask('ai.keep', [key]);
      await window.aven.ask('ai.models', []);
      await window.aven.call('saveSetting', ['ai', { on: true, model: 'test-fast', language: 'en', read: true }]);
      await window.aven.ask('agent.turn', ['here', true]);
    },
    [madeKey(), web],
  );
  await page.reload();
  await page.locator('.window').waitFor();
  // A class that was recorded: from Chromium's made-up sound, once.
  await page.keyboard.press('Control+n');
  await page.locator('.note-view .note').waitFor();
  await page.locator('.note-title').fill('A recorded class');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.locator('.layer [role="menuitem"]', { hasText: 'Recording' }).click();
  await page.locator('.voice-strip').waitFor();
  await page.waitForTimeout(1500);
  await page.locator('.voice-strip').getByRole('button', { name: 'Stop' }).click();
  await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 });
}

/** What the screens are opened with. */
function kitOf({ app, page }) {
  const kit = { app, page };
  kit.width = async (width) => {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 768), width);
    await page.waitForTimeout(350);
    kit.now = width;
  };
  kit.wide = async () => {
    if (await page.locator('.sidebar').isVisible()) return;
    await page.getByRole('button', { name: 'Back to the list' }).click();
  };
  kit.go = async (name) => {
    await kit.wide();
    await page.locator('.sidebar .side-row', { has: page.locator('.side-label', { hasText: new RegExp(`^${name}$`) }) }).first().click(); // prettier-ignore
  };
  kit.list = () => kit.go('Notes');
  kit.note = async () => {
    await kit.list();
    await page.locator('.list-row', { hasText: 'The Preamble' }).first().click();
    await page.locator('.note-title').waitFor();
  };
  kit.trash = async () => {
    await page.keyboard.press('Control+,');
    await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
    await page.getByRole('button', { name: 'Open trash' }).click();
    await page.locator('.list-row').first().click();
    await page.locator('.trash-bar').waitFor();
  };
  /** Back to where nothing is open. */
  kit.reset = async () => {
    for (let i = 0; i < 6; i += 1) {
      if (!(await page.locator('.dialog, .layer, .helper-box, .big-picture, .find-bar, .pen-bar').count())) break;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(80);
    }
    const stop = page.locator('.voice-strip').getByRole('button', { name: 'Stop' });
    if (await stop.count()) {
      await stop.click();
      await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 });
    }
    if (await page.locator('.window.is-full').count()) await page.keyboard.press('Control+Shift+F');
    await page.keyboard.press('Escape');
  };
  return kit;
}

const screens = SCREENS.filter((s) => !only || only.test(s.name));
/** Opens a screen; false, with the reason said, where it did not come. */
async function open(kit, screen, where, quietly) {
  try {
    await kit.reset();
    await screen.open(kit);
    await kit.page.locator(screen.root).first().waitFor({ timeout: 4000 });
    await kit.page.waitForTimeout(250);
    return true;
  } catch (e) {
    if (!quietly) report(false, `${screen.name} ${where}: did not open: ${e.message.split('\n')[0]}`);
    return false;
  }
}

async function look() {
  for (const scale of process.env.SCALES ? process.env.SCALES.split(',').map(Number) : [1, 1.25, 1.5]) {
    const run = await begin(scale);
    const kit = kitOf(run);
    const { page } = kit;
    for (const width of process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number) : [1366, 1093, 683]) {
      await kit.width(width);
      const problems = [];
      for (const screen of screens) {
        await kit.width(width);
        if (!(await open(kit, screen, `at ${width} px, ${scale * 100}%`))) continue;
        for (const theme of ['light', 'paper', 'dark']) {
          await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
          await page.waitForTimeout(220); // the colours' fade
          // Laid out the same in every theme, and at every scale its colours are the same.
          if (theme === 'light') {
            const seen = await page.evaluate(audit, [screen.root, CONTROLS]);
            if (!seen.count && screen.name !== 'comments' && screen.name !== 'outline')
              problems.push(`${screen.name}: no control at all`);
            problems.push(...seen.found.map((f) => `${screen.name}: ${f}`));
          }
          if (scale === 1 && width === 1366)
            problems.push(...(await page.evaluate(faint, screen.root)).map((f) => `${screen.name} (${theme}): ${f}`));
          // A picture of each in all themes would be 1,500; one theme for each width keeps what a person can look at.
          const shown = { 1366: 'light', 1093: 'paper', 683: 'dark' }[width];
          if (theme === shown)
            await page.screenshot({
              path: path.join(out, `${scale * 100}-${width}-${screen.name}.jpg`),
              type: 'jpeg',
              quality: 70,
              scale: 'css',
            });
        }
        await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
        await screen.close?.(kit);
        // The "[[" typed for the list of links is taken back.
        if (screen.name === 'link-picker') {
          await page.keyboard.press('Escape');
          for (let i = 0; i < 3; i += 1) await page.keyboard.press('Control+z');
        }
      }
      const unique = [...new Set(problems)];
      report(!unique.length, `${scale * 100}% at ${width} px: ${screens.length} screens`);
      for (const p of unique) say(`       ${p}`);
    }
    await run.app.close();
    clean(run.profile);
  }
}

/** What a press can change: the page, what has the keys, or what was asked of the system. */
const state = async (kit, c) => {
  const seen = await kit.page.evaluate(print, c);
  return { ...seen, page: `${seen.page}|${await kit.app.evaluate(() => globalThis.calls.join())}` };
};
/** Waits for the press to show itself. The pressed control having the keys is no sign of it. */
const changed = async (kit, before, c) =>
  until(async () => {
    const now = await state(kit, c);
    return now.page !== before.page || (!now.own && now.keys !== before.keys);
  }, 2500);
/* Needs a printer, which these machines have none of; the dialog of the system is the rest of it. */
const NEEDS_PRINTER = /^Print$/;
/* Taken last on its screen, since what it takes away is not there for the others. */
const TAKES = /trash|delete|remove|disconnect|forget|throw|take off|clear|restore|forget/i;

async function press() {
  for (const screen of screens) {
    let run = null;
    let kit;
    let page;
    /** A fresh Aven on a fresh library: what a press has hidden, moved or taken away is there again. */
    const fresh = async () => {
      if (run) {
        await run.app.close();
        clean(run.profile);
      }
      run = await begin(1);
      kit = kitOf(run);
      ({ page } = kit);
      await kit.width(1366);
    };
    const reopen = async (where) => {
      // An arrow in the list opens its note a moment later: past that, or it takes the place of the one asked for.
      await page.waitForTimeout(400);
      if (await open(kit, screen, where, true)) return true;
      await fresh();
      return open(kit, screen, where);
    };
    await fresh();
    if (!(await open(kit, screen, 'for the keys'))) {
      await run.app.close();
      clean(run.profile);
      continue;
    }
    // Keys first: the screen as it was opened.
    const lost = screen.elsewhere ? [] : await unreached(page, screen.root);
    // Opened anew: the walk with the keys goes through the list too, and its arrows open other notes on the way.
    await reopen('for the mouse');
    const all = (await page.evaluate(number, [screen.root, CONTROLS])).filter((c) => !c.off && !c.chosen);
    all.sort((a, b) => Number(TAKES.test(a.name)) - Number(TAKES.test(b.name)));
    const dead = [];
    const seen = new Set();
    for (const c of all) {
      if (NEEDS_PRINTER.test(c.name)) continue;
      // Rows of one kind do the same: the first two of them are pressed.
      const kind = `${c.tag} ${c.name.replace(/\d+/g, '').slice(0, 30)}`;
      if (seen.has(kind)) continue;
      seen.add(kind);
      // The line between two columns is dragged, not pressed: its keys are the arrows.
      const { drag } = c;
      for (const how of drag ? ['keys'] : ['mouse', 'keys']) {
        if (!(await reopen(`for ${c.name}`))) break;
        const find = async () => {
          const now = await page.evaluate(number, [screen.root, CONTROLS]);
          // The name of a recording holds the minute it was made in.
          const like = (name) => name.replace(/\d+/g, '0');
          const same = now.filter((n) => n.tag === c.tag && like(n.name) === like(c.name));
          return same.find((n) => n.name === c.name) ?? same[0];
        };
        let at = await find();
        // An earlier press took it away, greyed it or chose it, and was right to: on a fresh Aven it is there again.
        if (!at || at.off || at.chosen) {
          await fresh();
          if (!(await open(kit, screen, `for ${c.name}, anew`))) break;
          at = await find();
        }
        if (!at || at.off || at.chosen) {
          dead.push(`${c.name || c.tag} (${how}): not there to be pressed`);
          continue;
        }
        // In a note the editor draws a box anew when it is marked, and the mark is gone: then it is found by its name.
        const marked = page.locator(`[data-walk="${at.i}"]`);
        const named = page.locator(`[aria-label^=${JSON.stringify(c.name)}]`).first();
        const target = (await marked.count()) || !c.name ? marked : named;
        const before = await state(kit, at);
        try {
          if (how === 'mouse') {
            await target.click({ timeout: 2000, modifiers: [] });
          } else {
            await target.focus({ timeout: 2000 });
            if (at.tag === 'input' && ['text', 'search', 'password', ''].includes(at.type))
              await page.keyboard.type('a');
            else if (at.tag === 'textarea') await page.keyboard.type('a');
            else if (at.type === 'range')
              // At its end already, as a sound that was played, it can only go back.
              await page.keyboard.press((await target.evaluate((e) => e.value === e.max)) ? 'ArrowLeft' : 'ArrowRight');
            else if (drag) await page.keyboard.press('ArrowRight');
            else if (at.type === 'checkbox' || at.type === 'radio') await page.keyboard.press('Space');
            else await page.keyboard.press('Enter');
          }
          // A field takes the keys by a press alone.
          const field = (at.tag === 'input' && !['checkbox', 'radio', 'range'].includes(at.type)) || at.tag === 'textarea'; // prettier-ignore
          if (!(field && how === 'mouse') && !(await changed(kit, before, at)))
            dead.push(`${c.name || c.tag} (${how})`);
        } catch (e) {
          dead.push(`${c.name || c.tag} (${how}): ${e.message.split('\n')[0]}`);
        }
        await screen.close?.(kit).catch(() => undefined);
      }
    }
    // A screen with nothing on it to press was not there when it was looked at.
    report(all.length && !lost.length && !dead.length, `${screen.name}: ${all.length} controls, ${seen.size} kinds pressed`); // prettier-ignore
    if (lost.length) say(`       not reached by keys: ${lost.join('; ')}`);
    if (dead.length) say(`       nothing came of: ${dead.join('; ')}`);
    await run.app.close();
    clean(run.profile);
  }
}

await (mode === 'press' ? press() : look());
await ai.close();
site.close();
clean(stands);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
