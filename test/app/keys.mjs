/* npm run test:app, second part. It reads Settings > Shortcuts and presses every key shown
   there, then picks every row of the writing menus. Each one must do something, and one
   undo must take it back. A new command without a check here fails the run. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { pngOf } from '../fixtures/pictures.ts';
import { clean, fill, scratch, startApp, until } from './app.mjs';

const profile = scratch();
fill(profile);
// Insert, Recording listens: to Chromium's own made-up sound, never to a microphone.
const { app, page, trouble } = await startApp(profile, { args: ['--use-fake-device-for-media-stream'] });
// Insert, Picture, Video and File ask for a file: the dialog answers with one of these.
const chosen = [path.join(profile, 'one.png'), path.join(profile, 'notes.pdf'), path.join(profile, 'clip.webm')];
// A video made here from a drawn canvas.
const clip = await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [320, 180];
  const g = canvas.getContext('2d');
  const draw = () => {
    g.fillStyle = '#2b5f8a';
    g.fillRect(0, 0, 320, 180);
  };
  draw();
  const recorder = new MediaRecorder(canvas.captureStream(10), { mimeType: 'video/webm' });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const ended = new Promise((done) => (recorder.onstop = done));
  const timer = setInterval(draw, 100);
  recorder.start(200);
  await new Promise((done) => setTimeout(done, 1000));
  recorder.stop();
  await ended;
  clearInterval(timer);
  return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
});
writeFileSync(chosen[2], Buffer.from(clip));
writeFileSync(chosen[0], pngOf(40, 40));
writeFileSync(chosen[1], '%PDF-1.4 made up');
await app.evaluate(({ dialog }, files) => {
  dialog.showOpenDialog = async (win, options) => {
    const kind = ['Choose pictures', 'Choose files', 'Choose videos'].indexOf((options ?? win).title);
    return { canceled: false, filePaths: [files[Math.max(0, kind)]] };
  };
}, chosen);
let bad = 0;
let heard = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
  if (trouble.length > heard)
    process.stdout.write(`     the window complained during this: ${trouble.slice(heard).join(' | ')}\n`);
  heard = trouble.length;
};
/** The first place where two pages differ, for the message of a failed check. */
const diff = (was, now) => {
  let i = 0;
  while (i < was.length && was[i] === now[i]) i += 1;
  return `\n       was …${was.slice(Math.max(0, i - 50), i + 90)}\n       now …${now.slice(Math.max(0, i - 50), i + 90)}`;
};
const wait = (ms = 60) => page.waitForTimeout(ms);
const words = () =>
  page.evaluate(() => {
    const copy = document.querySelector('.note').cloneNode(true);
    copy.querySelectorAll('[class]').forEach((n) => n.classList.remove('ProseMirror-selectednode', 'selectedCell'));
    return copy.innerHTML;
  });
const press = async (keys) => {
  const names = { '←': 'ArrowLeft', '→': 'ArrowRight' };
  await page.keyboard.press(
    keys
      .map((k) => names[k] ?? k)
      .map((k) => (k === 'Ctrl' ? 'Control' : k))
      .join('+'),
  );
};

// What the app itself says its keys are.
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Shortcuts' }).click();
const shown = await page.evaluate(() =>
  [...document.querySelectorAll('.set-scroll .keys')].map((g) => ({
    group: g.previousElementSibling.textContent,
    rows: [...g.querySelectorAll('.set-row')].map((r) => ({
      label: r.firstElementChild.textContent,
      keys: r.querySelector('kbd').textContent.split(' '),
    })),
  })),
);
await page.keyboard.press('Escape');
const rows = (group) => shown.find((g) => g.group === group)?.rows ?? [];
check(
  'the shortcuts page lists its three groups',
  shown.length === 3 && shown.every((g) => g.rows.length),
  JSON.stringify(shown.map((g) => g.group)),
);

await page.locator('.side-label', { hasText: /^Notes$/ }).click();
await page.locator('.list-row', { hasText: 'Integrity and probity' }).first().click();
await wait(200);
const word = async () => {
  await page
    .locator('.note li', { hasText: 'Objectivity' })
    .locator('p')
    .first()
    .dblclick({ position: { x: 150, y: 10 } });
  await wait();
};
const caret = async (sel, text) => {
  await page
    .locator(`.note ${sel}`, { hasText: text })
    .last()
    .locator('p')
    .first()
    .click({ position: { x: 60, y: 10 } });
  await wait();
};
const seen = (sel) => page.locator(sel).isVisible();

// Writing: does something, and one undo takes it back.
const special = {
  Undo: async (keys) => {
    await word();
    await page.keyboard.press('Control+b');
    const b = await words();
    await press(keys);
    await wait();
    return (await words()) !== b;
  },
  Redo: async (keys) => {
    const b = await words();
    await press(keys);
    await wait();
    const ok = (await words()) !== b;
    await page.keyboard.press('Control+z');
    return ok;
  },
  'Tick the to-do': async (keys) => {
    await word();
    await page.keyboard.press('Control+Shift+9');
    await wait();
    const b = await words();
    await press(keys);
    await wait();
    const ticked = (await words()) !== b;
    await page.keyboard.press('Control+z');
    await wait();
    const back = (await words()) === b;
    await page.keyboard.press('Control+z');
    await wait();
    return ticked && back;
  },
  Link: async (keys) => {
    await word();
    await press(keys);
    await wait();
    await page.keyboard.type('pib.gov.in');
    const ok = (await page.locator('.link-box input').inputValue()) === 'pib.gov.in';
    await page.keyboard.press('Escape');
    return ok;
  },
  Comment: async (keys) => {
    await word();
    const b = await words();
    await press(keys);
    await wait();
    const open = await seen('.comment-box');
    await page.keyboard.type('Asked in the Mains');
    await page.keyboard.press('Enter');
    await wait(300);
    const marked = (await words()) !== b;
    await page.keyboard.press('Control+z');
    await wait();
    return open && marked && (await words()) === b;
  },
  'Show or hide all answers': async (keys) => {
    await word();
    await page.click('.toolbar > button:has-text("Insert")');
    await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Hidden answer$/ }).click();
    await wait();
    const made = await words();
    await press(keys); // the new one is open, so this closes it
    await wait();
    const closed = (await words()) !== made;
    await press(keys);
    await wait();
    const open = (await words()) === made;
    await page.keyboard.press('Control+z');
    await wait();
    return closed && open;
  },
  // Folding is not writing: it is taken back by pressing it again, and undo knows nothing of it.
  'Fold this part': async (keys) => {
    await page.locator('.note h2').first().click();
    const b = await words();
    await press(keys);
    await wait();
    const folded = (await words()) !== b;
    await press(keys);
    await wait();
    return folded && (await words()) === b;
  },
  Draw: async (keys) => {
    await word();
    await press(keys);
    await wait();
    const on = await seen('.pen-bar');
    await press(keys);
    await wait();
    const off = !(await seen('.pen-bar'));
    const b = await words();
    await page.keyboard.type('x');
    const writes = (await words()) !== b;
    await page.keyboard.press('Control+z');
    await wait();
    return on && off && writes && (await words()) === b;
  },
  Outdent: async (keys) => {
    await caret('li', 'Objectivity');
    await page.keyboard.press('Tab');
    await wait();
    const b = await words();
    await press(keys);
    await wait();
    const ok = (await words()) !== b;
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    return ok;
  },
};
for (const { label, keys } of rows('Writing')) {
  if (special[label]) {
    check(`${keys.join('+')}  ${label}`, await special[label](keys));
    continue;
  }
  if (label === 'Indent') await caret('li', 'Objectivity');
  else await word();
  const before = await words();
  await press(keys);
  await wait();
  const after = await words();
  await page.keyboard.press('Control+z');
  await wait();
  check(`${keys.join('+')}  ${label}`, after !== before, 'did nothing');
  const back = await words();
  check(`    one undo takes "${label}" back`, back === before, diff(before, back));
}

// The menus of the toolbar.
for (const [button, menu] of [
  ['.toolbar > button:has-text("Insert")', 'Insert'],
  ['.tool-text', 'Kind of text'],
]) {
  await word();
  await page.click(button);
  const names = await page.locator(`[role="menu"][aria-label="${menu}"] .menu-label`).allTextContents();
  await page.keyboard.press('Escape');
  check(`${menu}: the menu has rows`, names.length > 0);
  for (const name of names) {
    // It makes a note of its own: the box opens, and the note one is in stays as it is.
    if (name === 'Bring in a web page') {
      await word();
      const was = await words();
      await page.click(button);
      await page.locator(`[role="menu"][aria-label="${menu}"] .menu-label`, { hasText: name }).click();
      const box = page.locator('.web-box');
      const came = await until(async () => (await box.count()) === 1);
      await page.keyboard.press('Escape');
      const gone = await until(async () => (await box.count()) === 0);
      check(
        `${menu}: “${name}” opens its box, Escape closes it, the note stays`,
        came && gone && (await words()) === was,
      );
      continue;
    }
    if (menu === 'Kind of text' && name === 'Text') {
      await page.locator('.note h2, .note h1').first().click();
    } else await word();
    const before = await words();
    await page.click(button);
    await page.locator(`[role="menu"][aria-label="${menu}"] .menu-label`, { hasText: new RegExp(`^${name}$`) }).click();
    await wait();
    if (name === 'Picture' || name === 'File')
      await until(
        async () => (await page.locator(name === 'File' ? '.note .file-chip' : '.note .pic img').count()) > 0,
      );
    // Its place is held while the window tries whether it plays.
    if (name === 'Video') await until(async () => (await page.locator('.note .video').count()) > 0);
    if (name === 'Recording') {
      // Nothing is in the note while it runs. Stop puts it in, in one step.
      const strip = page.locator('.voice-strip');
      const on = await seen('.voice-strip');
      const still = (await words()) === before;
      await page.waitForTimeout(1300);
      await strip.getByRole('button', { name: 'Stop', exact: true }).click();
      await strip.waitFor({ state: 'detached' });
      const made = await page.locator('.note .rec').count();
      await page.locator('.note').focus();
      await page.keyboard.press('Control+z');
      await wait();
      const back = await words();
      check(
        `${menu}: ${name}, a strip, and one undo`,
        on && still && made === 1 && back === before,
        diff(before, back),
      );
      continue;
    }
    if (name === 'Drawing') {
      // The pen is on, so that one can draw at once. It is put away before the undo is looked at.
      const on = await seen('.pen-bar');
      await page.keyboard.press('Escape');
      const made = (await words()) !== before;
      await page.keyboard.press('Control+z');
      await wait();
      check(`${menu}: ${name}, the pen is on, and one undo`, on && made && (await words()) === before);
      continue;
    }
    if (name === 'Link') {
      check(`${menu}: ${name}`, await seen('.link-box'));
      await page.keyboard.press('Escape');
      continue;
    }
    const changed = (await words()) !== before;
    await page.keyboard.press('Control+z');
    await wait();
    const back = await words();
    check(`${menu}: ${name}, and one undo`, changed && back === before, changed ? diff(before, back) : 'did nothing');
  }
}

// This note's letters.
const size = () =>
  page.evaluate(() => getComputedStyle(document.querySelector('.page')).getPropertyValue('--note-size').trim());
const opens = { 'Find in this note': 0, 'Find and replace': 1 };
for (const { label, keys } of rows('Open note')) {
  if (label in opens) {
    await press(keys);
    await wait();
    const ok =
      (await seen('.find-bar')) && (await page.locator('[aria-label="Replace with"]').count()) === opens[label];
    await page.keyboard.press('Escape');
    check(`${keys.join('+')}  ${label}`, ok && !(await seen('.find-bar')));
    continue;
  }
  if (label.startsWith('Usual')) {
    // Two steps: one step from 16 px is the usual size itself.
    await page.keyboard.press('Control+=');
    await page.keyboard.press('Control+=');
    await wait();
  }
  const before = await size();
  await press(keys);
  await wait();
  check(`${keys.join('+')}  ${label}`, (await size()) !== before, before);
}

// Anywhere.
const anywhere = {
  'Search everything': async (keys) => {
    await press(keys);
    await wait();
    const ok = await seen('.palette');
    await page.keyboard.press('Escape');
    return ok;
  },
  'New note': async (keys) => {
    await press(keys);
    await wait(200);
    return (await page.locator('.note-title').inputValue()) === '' && !(await page.locator('.note').textContent());
  },
  'Show or hide the list': async (keys) => {
    const b = await seen('.note-list');
    await press(keys);
    await wait();
    const ok = (await seen('.note-list')) !== b;
    await press(keys);
    return ok;
  },
  'Full screen for the note': async (keys) => {
    await press(keys);
    await wait();
    const ok = !(await seen('.sidebar'));
    await press(keys);
    await wait();
    return ok && (await seen('.sidebar'));
  },
  'Print or save as PDF': async (keys) => {
    await page.locator('.list-row').first().click();
    await wait(400);
    await press(keys);
    await wait(400);
    const ok = await seen('.print-dialog');
    await page.keyboard.press('Escape');
    await wait();
    return ok && !(await seen('.print-dialog'));
  },
  Settings: async (keys) => {
    await press(keys);
    await wait();
    const ok = await seen('.settings');
    await page.keyboard.press('Escape');
    return ok;
  },
  'Undo in the list, the sidebar and Tasks': async (keys) => {
    const first = page.locator('.list-row', { hasText: 'Repo rate' }).first();
    await first.click();
    await wait(200);
    const pin = () => first.locator('.list-meta .icon').count();
    const was = await pin();
    await first.click({ button: 'right' });
    await page.locator('.layer [role="menuitem"]', { hasText: /^(Pin|Unpin)$/ }).click();
    await wait(300);
    const done = (await pin()) !== was;
    // In the note the same key is about the words, and leaves the list alone.
    await page.locator('.note').click();
    await press(keys);
    await wait(300);
    const alone = (await pin()) !== was;
    await first.focus();
    await press(keys);
    await wait(300);
    return done && alone && (await pin()) === was;
  },
  Back: async (keys) => {
    await page.locator('.list-row', { hasText: 'Essay openings' }).first().click();
    await wait(200);
    await page.locator('.list-row', { hasText: 'Repo rate' }).first().click();
    await wait(200);
    await press(keys);
    await wait(200);
    return (await page.locator('.note-title').inputValue()).startsWith('Essay openings');
  },
  Forward: async (keys) => {
    await press(keys);
    await wait(200);
    return (await page.locator('.note-title').inputValue()).startsWith('Repo rate');
  },
};
for (const { label, keys } of rows('Anywhere'))
  check(
    `${keys.join('+')}  ${label}`,
    anywhere[label] ? await anywhere[label](keys) : false,
    anywhere[label] ? '' : 'no check for this key yet',
  );

// A command of Note options only: it needs a table of one cell that holds an answer.
const cell = { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Answer: yes' }] }] };
await page.evaluate(
  (table) => window.aven.call('createNote', [{ title: 'Answer table', doc: { type: 'doc', content: [table] } }]),
  { type: 'table', content: [{ type: 'tableRow', content: [cell] }] },
);
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Answer table');
await page.locator('.palette-row', { hasText: 'Answer table' }).first().click();
await wait(400);
await page.keyboard.press('Escape');
// A table draws its handles a moment later, so the words of the note are compared, not the page's HTML.
const read = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.note table, .note [data-type="details"], .note td p, .note summary')]
      .map((el) => `${el.tagName} ${el.children.length ? '' : el.textContent}`)
      .join(),
  );
const unturned = await read();
await page.locator('[aria-label="Note options"]').click();
await page.locator('.note-menu [role="menuitem"]', { hasText: 'Turn answer tables into hidden answers (1)' }).click();
await wait(200);
const turned = (await page.locator('.note [data-type="details"]').count()) === 1;
await page.keyboard.press('Control+z');
await wait(200);
check('Note options: answer tables become hidden answers, and one undo', turned && (await read()) === unturned);

check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
