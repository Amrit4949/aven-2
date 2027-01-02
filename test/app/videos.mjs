/* npm run test:app: videos in a note. Insert and dropping take one in; what cannot be played is a file chip, and one
   over 200 MB is refused with its size. It plays where it stands, at up to 2×, jumps at once because it is served in
   parts, one thing at a time, in full screen and out of it; either edge makes it narrower or wider in one step of
   undo; the keys reach all of it. Playing writes nothing. The video is made here from a drawn canvas; all is made up.
   Runs by itself: it uses the clipboard and full screen. */
import { randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, openSync, readFileSync, statSync, truncateSync, writeFileSync, writeSync } from 'node:fs'; // prettier-ignore
import path from 'node:path';
import { cut, readPdf, textOf, wordsOf, dots } from './pdfKit.mjs';
import { noPrinter, saveAs } from './printKit.mjs';
import { start, until } from './pasteKit.mjs';
import { clean, scratch } from './app.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
const { page, app } = kit;
const files = scratch();
const made = (name, bytes) => {
  const at = path.join(files, name);
  writeFileSync(at, bytes);
  return at;
};

/** A video of `seconds`, each second another colour with its number; with sound where asked. Made in the window. */
const record = (seconds, type = 'video/webm', sound = false) =>
  page.evaluate(
    async ([seconds, type, sound]) => {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [640, 360];
      const g = canvas.getContext('2d');
      const colours = ['#2b5f8a', '#7aa7d9', '#3d7a4a', '#c2a14a', '#8a4b7a', '#b5653a'];
      let n = 0;
      const draw = () => {
        g.fillStyle = colours[Math.floor(n / 10) % colours.length];
        g.fillRect(0, 0, 640, 360);
        g.fillStyle = '#ffffff';
        g.font = '64px sans-serif';
        g.fillText(`Made up ${Math.floor(n / 10) + 1}`, 40, 190);
        g.fillRect(n % 600, 300, 40, 20);
        n += 1;
      };
      draw();
      const stream = canvas.captureStream(10);
      let audio;
      if (sound) {
        audio = new AudioContext();
        const out = audio.createMediaStreamDestination();
        const tone = audio.createOscillator();
        tone.frequency.value = 220;
        tone.connect(out);
        tone.start();
        stream.addTrack(out.stream.getAudioTracks()[0]);
      }
      const taken = type.startsWith('audio/') ? new MediaStream(stream.getAudioTracks()) : stream;
      const recorder = new MediaRecorder(taken, { mimeType: type });
      const parts = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      const done = new Promise((r) => (recorder.onstop = r));
      const timer = setInterval(draw, 100);
      recorder.start(200);
      await new Promise((r) => setTimeout(r, seconds * 1000));
      recorder.stop();
      await done;
      clearInterval(timer);
      await audio?.close();
      return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
    },
    [seconds, type, sound],
  );
const lecture = made('Lecture on rivers.webm', Buffer.from(await record(6, 'video/webm', true)));
const short = made('Short clip.webm', Buffer.from(await record(2)));
const mp4Works = await page.evaluate(() => MediaRecorder.isTypeSupported('video/mp4'));
const mp4 = mp4Works ? made('Clip in mp4.mp4', Buffer.from(await record(2, 'video/mp4'))) : null;
const wrong = made('Not a video.mp4', 'These are only words.');
const sound = made('Only sound.webm', Buffer.from(await record(1, 'audio/webm', true)));
const huge = made('Very long class.mp4', 'x');
truncateSync(huge, 201 * 1024 * 1024);

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const blocks = (id) => kit.doc(id);
const all = (list, type) => {
  const out = [];
  const visit = (n) => {
    if (n.type === type) out.push(n);
    (n.content ?? []).forEach(visit);
  };
  list.forEach(visit);
  return out;
};
const videos = page.locator('.note .video');
const answer = (open, save = '') =>
  app.evaluate(
    ({ dialog, shell }, [open, save]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: open });
      dialog.showSaveDialog = async () => ({ canceled: !save, filePath: save });
      globalThis.opened ??= [];
      shell.openPath = async (at) => {
        globalThis.opened.push(at);
        return '';
      };
    },
    [open, save],
  );
const insert = async (what = 'Video') => {
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: new RegExp(`^${what}$`) }).click();
};
const state = (n = 0) =>
  page.evaluate((n) => {
    const box = document.querySelectorAll('.note .video')[n];
    const v = box.querySelector('video');
    return { paused: v.paused, at: v.currentTime, length: v.duration, rate: v.playbackRate, muted: v.muted, time: box.querySelector('.video-time').textContent, w: v.videoWidth, broken: box.classList.contains('is-broken'), says: box.querySelector('.video-says').textContent, width: box.getBoundingClientRect().width }; // prettier-ignore
  }, n);
const snapshot = () =>
  JSON.stringify([
    sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
    sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
    sql('SELECT id, seconds, width, height, mime, words FROM files ORDER BY id'),
  ]);

// ---- in by Insert -------------------------------------------------------------------------------------------------
const id = await kit.fresh('A class in a note', [p(t('The class.')), p()]);
await answer([lecture]);
await insert();
check('Insert, Video puts a player in', await until(async () => (await videos.count()) === 1, 20_000));
await kit.saved();
const node = () => all(blocks(id), 'video')[0];
check('the note keeps its id and name only', node()?.attrs.name === 'Lecture on rivers.webm' && node().attrs.width === null, JSON.stringify(node())); // prettier-ignore
const row = one('SELECT * FROM files WHERE id = ?', node().attrs.id);
check('the file is kept as a video', row.mime === 'video/webm' && row.size === statSync(lecture).size, JSON.stringify(row)); // prettier-ignore
check('with its length and size beside it', row.seconds > 4.5 && row.seconds < 8 && row.width === 640 && row.height === 360, JSON.stringify(row)); // prettier-ignore
await until(async () => (await state()).length > 0 && (await state()).w === 640);
let s = await state();
check('it shows its picture and length', s.w === 640 && Math.abs(s.length - row.seconds) < 0.5 && s.time.startsWith('0:00 / 0:0'), JSON.stringify(s)); // prettier-ignore
check('at its own size, never wider than the page', s.width <= 662 && s.width >= 600, String(s.width));
check(
  'one undo takes it out',
  (await page.keyboard.press('Control+z'), await until(async () => (await videos.count()) === 0)),
);
await page.keyboard.press('Control+y');
check('and one redo brings it back', await until(async () => (await videos.count()) === 1));
await kit.saved();

// ---- what does not play, and what is too large -------------------------------------------------------------------
await page.locator('.note > p').first().click();
await page.keyboard.press('End');
await answer([wrong, sound]);
await insert();
await until(async () => (await page.locator('.note .file-chip').count()) === 2, 40_000);
await kit.saved();
check('a file that cannot be played as a video comes as a file', (await page.locator('.note .file-chip').count()) === 2 && (await videos.count()) === 1); // prettier-ignore
const filesBefore = sql('SELECT count(*) AS n FROM files')[0].n;
await answer([huge]);
await insert();
check('one over 200 MB is not taken, and said with its size', await until(async () => (await kit.toast()) === 'Larger than 200 MB, so not added: Very long class.mp4 (201 MB)'), await kit.toast()); // prettier-ignore
check('and nothing was kept of it', sql('SELECT count(*) AS n FROM files')[0].n === filesBefore);

// ---- dropped, and an mp4 ------------------------------------------------------------------------------------------
await kit.fresh('A dropped clip', [p(t('Start.')), p()]);
await page.evaluate(
  (bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'Dropped.webm', { type: 'video/webm' }));
    const line = document.querySelector('.note > p:last-child');
    const at = line.getBoundingClientRect();
    line.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: at.left + 2, clientY: at.top + 4 })); // prettier-ignore
  },
  [...readFileSync(short)],
);
check('a dropped video plays in the note', await until(async () => (await videos.count()) === 1, 20_000));
if (mp4) {
  await page.keyboard.press('Control+End');
  await answer([mp4]);
  await insert();
  check('an mp4 too', await until(async () => (await videos.count()) === 2, 20_000));
  await until(async () => (await state(1)).w === 640);
} else process.stdout.write('     this window records no mp4, so none is tried\n');
await kit.saved();

// ---- playing is only looking --------------------------------------------------------------------------------------
await kit.open('A class in a note');
await until(async () => (await state()).length > 0);
await wait(800);
const before = snapshot();
const control = (css, n = 0) => videos.nth(n).locator(css);
await control('.video-play').click();
await until(async () => (await state()).at > 0.5);
check('play plays', !(await state()).paused);
const speeds = [];
for (let i = 0; i < 4; i += 1) {
  await control('.video-speed').click();
  speeds.push(`${await control('.video-speed').textContent()}=${(await state()).rate}`);
}
check('the speed goes 1.25, 1.5, 2 and back to 1', speeds.join() === '1.25×=1.25,1.5×=1.5,2×=2,1×=1', speeds.join());
await control('.video-play').click();
check('pause pauses', (await state()).paused);
await control('.video-sound').click();
check('sound off and on', (await state()).muted && (await control('.video-sound').getAttribute('aria-label')) === 'Sound on'); // prettier-ignore
await control('.video-sound').click();
await videos.first().locator('video').click();
check('a press on the picture plays', await until(async () => !(await state()).paused));
await videos.first().locator('video').click();
check('and pauses', await until(async () => (await state()).paused));

// ---- served in parts -----------------------------------------------------------------------------------------------
const bytes = readFileSync(lecture);
const part = await page.evaluate(async (id) => {
  const a = await fetch(`aven://app/file/${id}`, { headers: { Range: 'bytes=1000-1999' } });
  return { status: a.status, range: a.headers.get('content-range'), type: a.headers.get('content-type'), rule: a.headers.get('content-security-policy'), bytes: [...new Uint8Array(await a.arrayBuffer())] }; // prettier-ignore
}, node().attrs.id);
check('and under the rule of every file of the library', String(part.rule).startsWith('sandbox;'), String(part.rule));
check('a part asked for is answered with 206 and those bytes', part.status === 206 && part.range === `bytes 1000-1999/${bytes.length}` && part.type === 'video/webm' && Buffer.from(part.bytes).equals(bytes.subarray(1000, 2000)), `${part.status} ${part.range} ${part.type}`); // prettier-ignore
const jump = await page.evaluate(async () => {
  const v = document.querySelector('.note .video video');
  const began = performance.now();
  await new Promise((done) => {
    v.addEventListener('seeked', done, { once: true });
    v.currentTime = v.duration / 2;
  });
  return { took: performance.now() - began, at: v.currentTime / v.duration };
});
check('a jump to the middle starts at once', jump.took < 1500 && Math.abs(jump.at - 0.5) < 0.1, JSON.stringify(jump));
await control('.video-line').evaluate((line) => {
  line.value = '1';
  line.dispatchEvent(new Event('input', { bubbles: true }));
});
check('the line jumps', await until(async () => Math.abs((await state()).at - 1) < 0.1));

// ---- full screen ---------------------------------------------------------------------------------------------------
const full = () => page.evaluate(() => document.fullscreenElement?.className ?? null);
await control('.video-full').click();
check('full screen fills the window with the video', await until(async () => String(await full()).includes('video')), String(await full())); // prettier-ignore
await page.keyboard.press('Escape');
check('and Esc leaves it', await until(async () => (await full()) === null), String(await full()));
await wait(300);
check('playing, jumping, the speed and full screen wrote nothing', snapshot() === before);

// ---- one thing at a time ----------------------------------------------------------------------------------------
const two = await kit.fresh('Two that play', [p(t('Two.'))]);
const ids = await page.evaluate(
  async ([a, b, c]) => {
    const add = (bytes, name) => window.aven.ask('file.add', [new Uint8Array(bytes), name]).then((f) => f.id);
    return [await add(a, 'first.webm'), await add(b, 'second.webm'), await add(c, 'class.webm')];
  },
  [[...readFileSync(lecture)], [...readFileSync(short)], [...readFileSync(sound)]],
);
await page.evaluate(
  ([ids]) => {
    const { editor } = document.querySelector('.note');
    editor.commands.insertContent([
      { type: 'paragraph', content: [{ type: 'video', attrs: { id: ids[0], name: 'first.webm', width: 50 } }] },
      { type: 'paragraph', content: [{ type: 'video', attrs: { id: ids[1], name: 'second.webm', width: 50 } }] },
      { type: 'paragraph', content: [{ type: 'recording', attrs: { id: ids[2], name: 'A class' } }] },
    ]);
  },
  [ids],
);
await until(async () => (await videos.count()) === 2 && (await state(1)).length > 0);
await control('.video-play', 0).click();
await until(async () => !(await state(0)).paused);
await control('.video-play', 1).click();
check('a second video stops the first', await until(async () => (await state(0)).paused && !(await state(1)).paused));
await page.locator('.note .rec-play').click();
check('a recording stops the video', await until(async () => (await state(1)).paused));
await control('.video-play', 0).click();
check('and a video the recording', await until(async () => (await page.locator('.note .rec-play').getAttribute('aria-label')) === 'Play')); // prettier-ignore
await control('.video-play', 0).click();
await kit.saved();
check('(the note of two is there)', all(blocks(two), 'video').length === 2);

// ---- the width -----------------------------------------------------------------------------------------------------
const widthNow = (n = 0) => all(blocks(two), 'video')[n].attrs.width;
const drag = async (side, by) => {
  const edge = await control(`.video-edge-${side}`).boundingBox();
  await videos.first().hover();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + by, edge.y + edge.height / 2, { steps: 5 });
  await page.mouse.up();
  await kit.saved();
};
await videos.first().scrollIntoViewIfNeeded();
await drag('right', 100);
const wider = widthNow();
check('the right edge dragged out makes it wider', wider > 58 && wider < 75, String(wider));
await page.keyboard.press('Control+z');
await kit.saved();
check('in one step of undo', widthNow() === 50, String(widthNow()));
await drag('left', -100);
check('the left edge dragged out makes it wider too', widthNow() > 58, String(widthNow()));
await drag('left', 100);
check('and dragged in narrower', widthNow() < 53 && widthNow() > 40, String(widthNow()));
const held = widthNow();
const edge = await control('.video-edge-right').boundingBox();
await page.mouse.move(edge.x + 4, edge.y + 20);
await page.mouse.down();
await page.mouse.move(edge.x + 150, edge.y + 20, { steps: 4 });
await page.keyboard.press('Escape');
await page.mouse.up();
await kit.saved();
check('Esc during a drag leaves it as it was', widthNow() === held && Math.abs((await state()).width - 660 * (held / 100)) < 4, `${widthNow()} ${(await state()).width}`); // prettier-ignore

// ---- by the keys ---------------------------------------------------------------------------------------------------
const chooseFirst = () =>
  page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    let place = null;
    editor.state.doc.descendants((node, pos) => {
      if (place === null && node.type.name === 'video') place = pos;
    });
    editor.view.focus();
    editor.commands.setNodeSelection(place);
  });
const chosen = () =>
  page.evaluate(() => document.querySelector('.note').editor.state.selection.node?.type.name ?? null);
const focused = () => page.evaluate(() => document.activeElement?.className ?? '');
// With the arrows, from the words before it.
await page.locator('.note > p').first().click();
await page.keyboard.press('End');
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowRight');
check('the arrows choose a video', (await chosen()) === 'video', String(await chosen()));
const docBefore = JSON.stringify(blocks(two));
await page.keyboard.press('Enter');
check('Enter takes the keys into its player, and writes nothing over it', (await focused()) === 'video-play' && (await videos.count()) === 2, await focused()); // prettier-ignore
const reached = [await focused()];
for (let i = 0; i < 5; i += 1) {
  await page.keyboard.press('Tab');
  reached.push(await focused());
}
const shown = await videos.first().locator('button:visible, input:visible').evaluateAll((all) => all.map((e) => e.className)); // prettier-ignore
check('Tab reaches every control the player shows', shown.length >= 5 && reached.slice(0, shown.length).join() === shown.join(), `${reached.join()} / ${shown.join()}`); // prettier-ignore
await page.keyboard.press('Shift+Tab');
await page.keyboard.press('Shift+Tab');
await page.keyboard.press('Shift+Tab');
await page.keyboard.press('Enter');
check('the keys press them', (await state()).rate === 1.25, String((await state()).rate));
await page.keyboard.press('Escape');
check('Esc gives the keys back to the note, the video chosen', (await focused()).includes('ProseMirror') && (await chosen()) === 'video', await focused()); // prettier-ignore
const menu = page.locator('[role="menu"][aria-label="Video"]');
/** The menu by the menu key, once it has taken the keys: it does so a moment after it stands. */
const menuByKeys = async () => {
  await page.keyboard.press('Shift+F10');
  await menu.waitFor();
  await until(() => page.evaluate(() => document.activeElement?.closest('[role="menu"]') !== null));
};
await menuByKeys();
const offered = await menu.locator('.menu-label').allTextContents();
check('the menu key offers all of it', ['Play', 'Back 10 seconds', 'Forward 10 seconds', 'Full screen', '75 % of the page', 'Its own size', 'Open a copy', 'Save as…', 'Delete'].every((w) => offered.includes(w)), offered.join()); // prettier-ignore
await menu.locator('button', { hasText: '75 % of the page' }).focus();
await page.keyboard.press('Enter');
await kit.saved();
check('and a width chosen there is kept, in one step', widthNow() === 75, String(widthNow()));
await page.keyboard.press('Control+z');
await kit.saved();
check('(undone)', JSON.stringify(blocks(two)) === docBefore);
// A row pressed in the very moment the menu stands, before it has taken the keys: they still go back to the note.
await chooseFirst();
await page.evaluate(() => {
  const seen = new MutationObserver(() => {
    const row = [...document.querySelectorAll('[role="menu"][aria-label="Video"] button')].find((b) =>
      b.textContent.includes('25 % of'),
    );
    if (!row) return;
    seen.disconnect();
    row.click();
  });
  seen.observe(document.body, { childList: true, subtree: true });
});
await page.keyboard.press('Shift+F10');
await until(() => widthNow() === 25);
await kit.saved();
await page.keyboard.press('Control+z');
await kit.saved();
check('a width chosen at once is taken back by Ctrl+Z all the same', widthNow() === 50, String(widthNow()));
await chooseFirst();
await menuByKeys();
await menu.locator('button', { hasText: 'Play' }).first().focus();
await page.keyboard.press('Enter');
check('Play in the menu plays', await until(async () => !(await state()).paused));
await control('.video-play').click();
await videos.first().click({ button: 'right', position: { x: 60, y: 40 } });
await menu.waitFor();
await menu.locator('button', { hasText: 'Open a copy' }).click();
const openedCopy = () => app.evaluate(() => globalThis.opened ?? []);
await until(async () => (await openedCopy()).length === 1);
check('"Open a copy" opens a copy, never the library’s own file', (await openedCopy())[0]?.endsWith('first.webm') && !(await openedCopy())[0].includes(`${path.sep}Library${path.sep}`), String((await openedCopy())[0])); // prettier-ignore

// ---- copied, counted, searched --------------------------------------------------------------------------------------
await kit.open('Two that play');
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+c');
const copy = await kit.fresh('A copy of two', [p()]);
await kit.paste();
await kit.saved();
const copied = all(blocks(copy), 'video').map((v) => `${v.attrs.name} ${v.attrs.width}`);
check('copied and pasted, both videos come with their widths', copied.join() === 'first.webm 50,second.webm ' + widthNow(1), copied.join()); // prettier-ignore
const textOfNote = one('SELECT text FROM notes WHERE id = ?', two).text;
check('a video’s name is among the words of its note', textOfNote.includes('first.webm') && textOfNote.includes('second.webm'), textOfNote); // prettier-ignore

// ---- printed -----------------------------------------------------------------------------------------------------
await kit.open('A class in a note');
await until(async () => (await state()).length > 0);
await noPrinter(app);
const out = scratch();
const unprinted = snapshot();
await page.keyboard.press('Control+p');
const dialog = page.locator('.print-dialog');
await until(async () => Number((await page.locator('.print-sheets').getAttribute('data-pages')) ?? 0) > 0, 30_000);
await wait(1500);
await saveAs(app, path.join(out, 'video.pdf'));
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
await until(async () => existsSync(path.join(out, 'video.pdf')) && (await dialog.count()) === 0, 60_000);
const printedBytes = readFileSync(path.join(out, 'video.pdf'));
const pdf = readPdf(printedBytes);
const words = textOf(pdf);
check('printed, it is named with its length', words.includes(wordsOf(`Video Lecture on rivers webm 0 0${Math.floor(row.seconds)}`).join('')), words.slice(0, 200)); // prettier-ignore
check('with its first picture', pdf.pages.some((_, i) => dots(printedBytes, i).colour > 20_000), String(dots(printedBytes, 0).colour)); // prettier-ignore
check('and nothing cut at an edge', cut(pdf) === 0);
check('printing wrote nothing', snapshot() === unprinted);

// ---- gone, and unplayable --------------------------------------------------------------------------------------------
const broken = await kit.fresh('Broken ones', [p(t('Two.'))]);
const words2 = await page.evaluate((b) => window.aven.ask('file.add', [new Uint8Array(b), 'words.mp4']).then((f) => f.id), [...readFileSync(wrong)]); // prettier-ignore
await page.evaluate(
  ([words]) => {
    const { editor } = document.querySelector('.note');
    editor.commands.insertContent([
      { type: 'paragraph', content: [{ type: 'video', attrs: { id: words, name: 'words.mp4' } }] },
      { type: 'paragraph', content: [{ type: 'video', attrs: { id: '0'.repeat(32), name: 'gone.mp4' } }] },
    ]);
  },
  [words2],
);
await until(async () => (await state(0)).broken && (await state(1)).broken && (await state(1)).says !== '');
check('a file that cannot play says so, with "Open"', (await state(0)).says === 'Cannot be played here' && (await control('.video-open', 0).isVisible()), (await state(0)).says); // prettier-ignore
check('one that is not here says that', (await state(1)).says === 'Not on this computer' && !(await control('.video-open', 1).isVisible()), (await state(1)).says); // prettier-ignore
await control('.video-open', 0).click();
check('"Open" opens a copy', await until(async () => (await openedCopy()).some((f) => f.endsWith('words.mp4'))));
// The file that is not here was asked for, and not found: that is no fault of the window.
const expected = kit.trouble.filter((line) => line.includes('404'));
kit.trouble.splice(0, kit.trouble.length, ...kit.trouble.filter((line) => !expected.includes(line)));
await kit.saved();
check('(they are kept as they are)', all(blocks(broken), 'video').length === 2);

// ---- a large one ------------------------------------------------------------------------------------------------------
/** The short video with a stretch of nothing behind it, which a player passes over: as large as a class. */
const large = path.join(files, 'A class of 199 MB.webm');
copyFileSync(short, large);
// Bytes that are really there, so that copying and reading them takes the time a class takes.
const pad = 199 * 1024 * 1024 - statSync(large).size - 9;
const head = Buffer.alloc(9);
head[0] = 0xec;
head[1] = 0x01;
head.writeUIntBE(pad, 3, 6);
const handle = openSync(large, 'a');
writeSync(handle, head);
for (let left = pad; left > 0; left -= 1 << 20) writeSync(handle, randomBytes(Math.min(left, 1 << 20)));
closeSync(handle);
const big = await kit.fresh('A large class', [p(t('Words before. ')), p()]);
await page.evaluate(() => {
  window.took = [];
  window.addEventListener('keydown', () => { const began = performance.now(); requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - began), 0)); }, true); // prettier-ignore
});
await answer([large]);
const began = Date.now();
await insert();
await page.locator('.note > p').first().click();
await page.keyboard.press('End');
let typed = 0;
while (!(await videos.count()) && Date.now() - began < 90_000) {
  await page.keyboard.press('a');
  typed += 1;
  await wait(50);
}
const took = Date.now() - began;
await wait(300);
const slowest = Math.round(Math.max(0, ...(await page.evaluate(() => window.took))));
process.stdout.write(`     a video of 199 MB: in after ${(took / 1000).toFixed(1)} s; ${typed} letters typed meanwhile, the slowest ${slowest} ms\n`); // prettier-ignore
check('a video of 199 MB goes in', (await videos.count()) === 1, String(took));
check('and the window keeps answering meanwhile', slowest < 500, `${slowest} ms`);
await kit.saved();
check('(it is in the note, with the words typed)', all(blocks(big), 'video').length === 1 && JSON.stringify(blocks(big)).includes('Words before. a')); // prettier-ignore

// ---- full screen for Aven's own window, and a page that calls itself a video ---------------------------------------
const elsewhere = await app.evaluate(async ({ BrowserWindow }) => {
  const other = new BrowserWindow({ width: 300, height: 200, show: true });
  await other.loadURL('aven://read-page/');
  // A page that may not is given no answer at all.
  const how = await other.webContents.executeJavaScript(
    "Promise.race([document.documentElement.requestFullscreen().then(() => 'allowed', () => 'refused'), new Promise((done) => setTimeout(done, 1500, 'refused'))]).then((how) => `${how}, ${Boolean(document.fullscreenElement)}`)",
    true,
  );
  const sees = other.isFullScreen();
  other.destroy();
  return `${how}, ${sees}`;
});
check('another page of Aven gets no full screen', elsewhere === 'refused, false, false', elsewhere);
const page_ = '<!doctype html><script>parent.ran = document.title = "ran"</script><p>a page</p>';
const posing = await page.evaluate(
  (words) => window.aven.ask('file.add', [new TextEncoder().encode(words), 'Film.mp4']).then((f) => f.id),
  page_,
);
const given = await page.evaluate(async (id) => {
  const answers = [];
  for (const range of [null, 'bytes=0-', 'bytes=0-9']) {
    const a = await fetch(`aven://app/file/${id}`, range ? { headers: { range } } : {});
    answers.push([a.status, a.headers.get('content-type'), a.headers.get('x-content-type-options'), (a.headers.get('content-security-policy') ?? '').split(';')[0]].join(' ')); // prettier-ignore
  }
  return answers;
}, posing);
check('a page named .mp4 is given as a video, never guessed at, and may run nothing', given.every((a) => /^20[06] video\/mp4 nosniff sandbox$/.test(a)), given.join(' | ')); // prettier-ignore
const opened = await app.evaluate(async ({ BrowserWindow }, id) => {
  const other = new BrowserWindow({ width: 300, height: 200, show: false });
  other.loadURL(`aven://app/file/${id}`).catch(() => undefined);
  await new Promise((done) => setTimeout(done, 1000));
  // Where nothing may run, not even this is answered.
  const asked = other.webContents.executeJavaScript('document.title + document.querySelectorAll("p").length');
  const said = await Promise.race([asked.catch(() => 'nothing'), new Promise((done) => setTimeout(done, 1000, 'nothing'))]); // prettier-ignore
  const title = other.getTitle();
  other.destroy();
  return `${said} ${title}`;
}, posing);
check('and opened as a page it is none', opened.startsWith('nothing') && !opened.includes('ran'), opened);

clean(files);
clean(out);
await kit.end();
