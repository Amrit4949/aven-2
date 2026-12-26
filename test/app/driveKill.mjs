/* npm run test:app: the first Drive copy, with Aven killed twice while it writes a large file. At no moment is there half
   a file under a real name, and in the end the copy is the library. A made-up "Aven Notes" lies beside it and must not
   change by one byte. */
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import {
  compare,
  compareBack,
  filesIn,
  halfFiles,
  print,
  rows,
  switchOn,
  waiting,
  written,
  wrongIn,
} from './driveKit.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'profile');
const drive = path.join(dir, 'My Drive');
const root = path.join(drive, 'Aven Library');
const old = path.join(drive, 'Aven Notes');
mkdirSync(path.join(old, 'notes'), { recursive: true });
for (const name of ['Preamble.md', 'संविधान.md', 'library.json']) writeFileSync(path.join(old, 'notes', name), `old ${name}`); // prettier-ignore
const oldBytes = print(old);
fill(profile);
switchOn(profile, drive, 'heavy');
const live = ask(profile, 'SELECT count(*) AS n FROM notes WHERE trashedAt IS NULL')[0].n;
const before = rows(profile);

const runs = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** A large file that is being written at this moment: how much of it is there. */
const begun = () => {
  const folder = path.join(root, '_aven', 'files');
  if (!existsSync(folder)) return 0;
  const part = readdirSync(folder).find((name) => name.endsWith('.part-aven'));
  return part ? (statSync(path.join(folder, part), { throwIfNoEntry: false })?.size ?? 0) : 0;
};
for (const time of ['once', 'twice']) {
  const { app } = await startApp(profile);
  // On Windows `app.process()` is only the shell that started Aven, so Aven is asked for its own number.
  const pid = await app.evaluate(() => process.pid);
  for (const end = Date.now() + 60_000; begun() < 1 << 20 && Date.now() < end;)
    await new Promise((done) => {
      setTimeout(done, 1);
    });
  process.kill(pid, 'SIGKILL');
  await until(() => !runs(pid), 10_000);
  const left = begun();
  check(`killed ${time}, in the middle of a file`, left > 0 && left < 60 << 20, `${left} bytes of it are there`);
  const half = halfFiles(profile, root);
  check(
    `no half file under a real name, ${written(profile)} of ${live} notes written`,
    half === 0,
    `${half} half files`,
  );
}
const { app, page, trouble } = await startApp(profile);
check('started again it finishes', await until(() => waiting(profile) === 0, 120_000), `${waiting(profile)} wait`);
await page.waitForTimeout(500);
let numbers = compare(profile, root);
check(
  'and the copy is the library, in every column and byte',
  wrongIn(numbers).length === 0,
  wrongIn(numbers).join('; '),
);
check('no file was taken for someone else’s', ask(profile, "SELECT 1 FROM copied WHERE kind IN ('theirs', 'old', 'going')").length === 0); // prettier-ignore
check('nothing lies in the trash there', !existsSync(path.join(root, '_aven', 'trash')));
check('no note, version, old record or file row was changed by it', rows(profile) === before);
check('the folder "Aven Notes" is the same to the byte', print(old) === oldBytes);

// Written, renamed, put into the trash, and started again.
const [a, b, c] = ask(profile, "SELECT id, rev FROM notes WHERE title LIKE 'Note 1_' ORDER BY id LIMIT 3");
const call = (name, ...args) => page.evaluate(([n, x]) => window.aven.call(n, x), [name, args]);
await call('saveNote', a.id, { title: 'राष्ट्रपति: CON?' }, a.rev);
await call('saveNote', b.id, { doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'new words' }] }] } }, b.rev); // prettier-ignore
await call('trash', [c.id]);
await app.close();
const again = await startApp(profile);
check('changes made just before closing are written after the next start', await until(() => waiting(profile) === 0, 60_000)); // prettier-ignore
await again.page.waitForTimeout(500);
numbers = compare(profile, root);
check('the copy is the library again', wrongIn(numbers).length === 0, wrongIn(numbers).join('; '));
check('the old names lie in the trash there', filesIn(path.join(root, '_aven', 'trash')).length === 2);
check('the folder "Aven Notes" is still the same to the byte', print(old) === oldBytes);
check(
  'no error in the window',
  trouble.length + again.trouble.length === 0,
  [...trouble, ...again.trouble].join(' | '),
);
await again.app.close();

// Brought back into a new Aven, which is killed in the middle of it, and then once more.
// A folder of its own: where the app ran for more than half a minute the first one holds a copy of the library from before
// the changes above, and the next one is a week away.
const fresh = path.join(dir, 'other', 'My Drive');
mkdirSync(fresh, { recursive: true });
switchOn(profile, fresh, 'library', 'now');
const two = path.join(dir, 'two');
process.env.AVEN_DRIVES = path.dirname(fresh);
const back = async () => {
  const run = await startApp(two);
  const dialog = run.page.locator('.dialog.bring');
  if (
    await dialog.waitFor({ timeout: 2000 }).then(
      () => true,
      () => false,
    )
  ) {
    await dialog.getByRole('button', { name: 'Look into it' }).click();
  } else {
    // Something is here already, so nobody asks at the start.
    await run.page.keyboard.press('Control+,');
    await run.page.locator('.set-groups .side-row', { hasText: 'Drive copy' }).click();
    await run.page.locator('.set-scroll').getByRole('button', { name: 'Bring back', exact: true }).click();
  }
  await dialog.getByRole('button', { name: 'Bring back', exact: true }).click({ timeout: 60_000 });
  return { ...run, dialog };
};
const come = () => ask(two, 'SELECT count(*) AS n FROM notes')[0].n;
const total = ask(profile, 'SELECT count(*) AS n FROM notes')[0].n;
let run = await back();
const pid = await run.app.evaluate(() => process.pid);
for (const end = Date.now() + 60_000; come() < 20 && Date.now() < end;)
  await new Promise((done) => {
    setTimeout(done, 1);
  });
process.kill(pid, 'SIGKILL');
await until(() => !runs(pid), 10_000);
const cut = come();
check('killed while notes are brought back', cut >= 20 && cut < total, `${cut} of ${total} are here`);
run = await back();
await run.dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 120_000 });
check('the older texts are still offered then, and all comes', (await run.dialog.innerText()).includes('every word checked')); // prettier-ignore
await run.app.close();
const whole = compareBack(profile, two, { history: true });
check(`it is the same library: ${whole.notes} notes, ${whole.files} files, ${whole['older texts']} older texts`, wrongIn(whole).length === 0, wrongIn(whole).join('; ')); // prettier-ignore
check('the folder "Aven Notes" is the same to the byte after it', print(old) === oldBytes);
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
