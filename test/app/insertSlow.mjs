/* npm run test:app: Insert, "File", "Picture" and "Video" where the file takes its time to be copied in, as 200 MB on a
   slow disk do. What is typed meanwhile stays whole, a note gone to meanwhile is left as it is, words chosen there too,
   and "Cancel" changes nothing. The dialog of the system and the slow disk are stood in for; all is made up. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { start } from './pasteKit.mjs';
import { png } from '../fixtures/incoming.mjs';

const kit = await start();
const { check, page, app, wait } = kit;
const given = { File: path.join(kit.profile, 'Outline.pdf'), Picture: path.join(kit.profile, 'map.png'), Video: path.join(kit.profile, 'Talk.mp4') }; // prettier-ignore
writeFileSync(given.File, 'made-up paper');
writeFileSync(given.Picture, png(60, 40));
writeFileSync(given.Video, 'made-up film, which cannot be played');
await app.evaluate(({ ipcMain }) => {
  const real = ipcMain._invokeHandlers.get('app');
  ipcMain.removeHandler('app');
  ipcMain.handle('app', async (event, name, args) => {
    const answer = await real(event, name, args);
    if (name === 'file.pick') await new Promise((done) => setTimeout(done, 1500));
    return answer;
  });
});
const choose = (file) =>
  app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: !file, filePaths: file ? [file] : [] });
  }, file);
const insert = async (what) => {
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: new RegExp(`^${what}$`) }).click();
};
const t = (text) => ({ type: 'text', text });
const p = (text) => ({ type: 'paragraph', ...(text ? { content: [t(text)] } : {}) });
/** What a note holds, in order: its words, and "[kind]" for anything else in a line. */
const line = (id) => kit.doc(id).map((b) => (b.content ?? []).map((n) => n.text ?? `[${n.type}]`).join('')).join(' / '); // prettier-ignore

const second = await kit.make('Second', [p('Words that are chosen here.')]);
const was = line(second);
// A file that says it is a video and cannot be played comes as a file.
for (const [what, kind] of [
  ['File', 'attachment'],
  ['Picture', 'picture'],
  ['Video', 'attachment'],
]) {
  // prettier-ignore
  await choose(given[what]);
  const id = await kit.fresh(`First ${what}`, [p('One.')]);
  await insert(what);
  await page.keyboard.type(' typed meanwhile', { delay: 110 });
  await wait(900);
  await kit.saved();
  check(`${what}: the words typed meanwhile stay whole, after it`, line(id) === `One.[${kind}] typed meanwhile`, line(id)); // prettier-ignore

  await insert(what);
  await kit.open('Second');
  await page.locator('.note p').last().click();
  await page.keyboard.press('Control+a');
  await wait(1900);
  check(`${what}: another note gone to meanwhile is as it was, its words still chosen`, line(second) === was && (await page.evaluate(() => getSelection().toString())).includes('chosen here'), line(second)); // prettier-ignore
  await kit.open(`First ${what}`);
  check('and it is in the note it was asked for', line(id).split(`[${kind}]`).length === 3, line(id));
}

// ---- nothing chosen ------------------------------------------------------------------------------------------------
await choose(null);
const third = await kit.fresh('Third', [p('Some words stay.')]);
const before = kit.snapshot();
await kit.caret(1, 5);
await insert('File');
await wait(1900);
check('"Cancel" changes nothing', line(third) === 'Some words stay.' && kit.snapshot() === before, line(third));
check('and the words that were chosen are chosen', (await page.evaluate(() => getSelection().toString())) === 'Some'); // prettier-ignore
check('no grey box is left', (await page.evaluate(() => document.querySelector('.note').textContent)) === 'Some words stay.' && (await page.locator('.note .paste-wait').count()) === 0); // prettier-ignore
await kit.end();
