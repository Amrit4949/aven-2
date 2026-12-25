/* What the tests of pasting and pictures share: a new library, notes made and opened, and the clipboard as
   other programs fill it. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

export { until };

/** With `netLog`, what the app asks the network for is written to `kit.netLog`. */
export async function start({ netLog = false } = {}) {
  const profile = scratch();
  const kit = { profile, netLog: path.join(profile, 'net.json') };
  Object.assign(kit, await startApp(profile, { args: netLog ? [`--log-net-log=${kit.netLog}`] : [] }));
  let bad = 0;
  kit.check = (name, ok, more = '') => {
    if (!ok) bad += 1;
    process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
  };
  const page = () => kit.page;
  kit.wait = (ms = 150) => page().waitForTimeout(ms);
  kit.sql = (query, ...values) => ask(profile, query, ...values);
  kit.one = (query, ...values) => kit.sql(query, ...values)[0];
  kit.make = (title, content = [{ type: 'paragraph' }]) =>
    page().evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
      title,
      doc: { type: 'doc', content },
    });
  kit.doc = (id) => JSON.parse(kit.one('SELECT doc FROM notes WHERE id = ?', id).doc).content;
  kit.title = () => page().locator('.note-title').inputValue();
  kit.open = async (name) => {
    await page().keyboard.press('Control+k');
    await page().locator('.palette input').fill(name);
    await page().locator('.palette-row', { hasText: name }).first().click();
    await until(async () => (await kit.title()) === name);
    await kit.wait(400);
    await page().keyboard.press('Escape'); // the lit words of the search
  };
  /** Makes a note with these blocks, opens it and puts the caret at its end. */
  kit.fresh = async (name, content) => {
    const id = await kit.make(name, content);
    await kit.open(name);
    await page().locator('.note > *').last().click();
    await page().keyboard.press('Control+End');
    return id;
  };
  /** The note as saved: waits until the save after typing has come. */
  kit.saved = async () => {
    await kit.wait(700);
    await until(async () => (await page().locator('.save-state').textContent()) === 'All changes saved');
  };
  /** Puts the caret at a place of the note, or chooses from there to `to`: the same in the editor and the page. */
  kit.caret = async (from, to = from) => {
    await page().evaluate(
      (range) => {
        const { editor } = document.querySelector('.note');
        editor.view.focus();
        editor.commands.setTextSelection(range);
      },
      { from, to },
    );
    await kit.wait(120);
  };
  kit.clear = () => kit.app.evaluate(({ clipboard }) => clipboard.clear());
  kit.copyHtml = (html, text = '') =>
    kit.app.evaluate(
      async ({ clipboard, ClipboardItem }, [html, text]) => {
        await clipboard.write([new ClipboardItem({ 'text/html': html, ...(text ? { 'text/plain': text } : {}) })]);
      },
      [html, text],
    );
  kit.copyText = (text) => kit.app.evaluate(({ clipboard }, text) => clipboard.writeText(text), text);
  kit.copyImage = (bytes) =>
    kit.app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
      const blob = new Blob([Buffer.from(data, 'base64')], { type: 'image/png' });
      await clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    }, Buffer.from(bytes).toString('base64'));
  /** A picture that no other is like, put there by the page; answers its size in bytes. */
  kit.copyNoise = (width, height) =>
    page().evaluate(
      async ([width, height]) => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [width, height];
        const g = canvas.getContext('2d');
        const image = g.createImageData(width, height);
        const { data } = image;
        for (let i = 0; i < data.length; i += 1) data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
        g.putImageData(image, 0, 0);
        const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return blob.size;
      },
      [width, height],
    );
  kit.paste = () => page().keyboard.press('Control+v');
  kit.fixture = (name) => readFileSync(`test/fixtures/paste/${name}`, 'utf8');
  kit.toast = () =>
    page()
      .locator('.toast span')
      .textContent({ timeout: 500 })
      .catch(() => '');
  kit.says = (text) => until(async () => (await kit.toast()) === text);
  kit.snapshot = () =>
    JSON.stringify([
      kit.sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
      kit.sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
    ]);
  /** The web addresses asked for. Only once the app is closed. */
  kit.asked = () => [
    ...new Set([...readFileSync(kit.netLog, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1])),
  ];
  kit.end = async () => {
    kit.check('no error in the window', kit.trouble.length === 0, kit.trouble.join(' | ').slice(0, 600));
    await kit.app.close().catch(() => undefined);
    clean(profile);
    process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
    process.exit(bad ? 1 : 0);
  };
  return kit;
}
