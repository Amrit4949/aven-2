/* npm run test:app: Settings, About. The version, where the library is, the facts for help put on the clipboard and
   shown, holding no word of a note, and the licences of what Aven is made of. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const profile = scratch();
fill(profile);
const { app, page, trouble } = await startApp(profile);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'About' }).click();
const body = page.locator('.set-scroll');
check('About shows the version', await until(async () => (await body.innerText()).includes(version)));
check('and where the library is', (await body.innerText()).includes(path.join(profile, 'Library')));
await app.evaluate(({ clipboard }) => clipboard.clear());
await page.getByRole('button', { name: 'Copy facts for help' }).click();
await page.locator('.set-scroll > pre').waitFor();
const facts = await app.evaluate(({ clipboard }) => clipboard.readText());
check('the facts are on the clipboard, and shown', facts.includes('Notes: ') && (await page.locator('.set-scroll > pre').textContent()) === facts, facts); // prettier-ignore
const titles = await page.evaluate(async () => (await window.aven.call('list', [{}, 'updated', 100])).notes.map((n) => n.title)); // prettier-ignore
check(
  'they hold no title of a note, and no path',
  !titles.filter(Boolean).some((t) => facts.includes(t)) && !facts.includes(profile),
);
const licences = page.locator('.licences details');
const many = await licences.count();
check('the licences of all that Aven is made of are listed', many > 50, `${many}`);
for (const name of ['react', 'electron', '@fontsource/noto-sans-devanagari']) {
  const entry = licences.filter({ has: page.locator('summary b', { hasText: new RegExp(`^${name}$`) }) });
  await entry.locator('summary').click();
  check(`${name} has its text`, (await entry.locator('pre').innerText()).length > 200);
}
check('no error in the window', !trouble.length, trouble.join(' | '));
await app.close();
clean(profile);
process.exit(bad ? 1 : 0);
