/* npm run test:app: recording, as the owner meets it. All sound is Chromium's made-up one, made as the test runs. */
import { statSync } from 'node:fs';
import { realFocus, until } from './app.mjs';
import { p, startHelper, t } from './helperKit.mjs';
import { ask } from './library.mjs';
import { FAKE_SOUND, fileOf, jump, live, partBytes, parts, press, record, recordingsIn, shape, stop, times, watchTracks } from './voiceKit.mjs'; // prettier-ignore

const kit = await startHelper({ args: [FAKE_SOUND] });
const { check, wait, sql, saved } = kit;
const { profile } = kit;
const again = async () => {
  await kit.again();
  await watchTracks(kit.page);
};
await watchTracks(kit.page);
let { page } = kit;
const note = (id) => JSON.parse(kit.stored(id).doc);
const only = (id) => recordingsIn(note(id))[0]?.attrs;
const make = async (title, words) => {
  const id = await kit.note(
    title,
    words.map((w) => p(t(w))),
  );
  await kit.open(title);
  return id;
};

/** What the page is given when it asks for the microphone: "given", or the name of the refusal. */
const asked = (what) =>
  page.evaluate(async ([kind, constraints]) => {
    try {
      const stream = kind === 'screen' ? await navigator.mediaDevices.getDisplayMedia(constraints) : await navigator.mediaDevices.getUserMedia(constraints); // prettier-ignore
      stream.getTracks().forEach((track) => track.stop());
      return 'given';
    } catch (e) {
      return e.name;
    }
  }, what);
const SOUND = ['user', { audio: true }];
// The old way to the screen and its sound. (Sound alone this way is no request at all: Chromium ends such a page.)
const DESKTOP = ['user', { audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: { mandatory: { chromeMediaSource: 'desktop' } } }]; // prettier-ignore
const others = async (when) => {
  for (const [name, what] of [
    ['a camera', ['user', { video: true }]],
    ['a camera with sound', ['user', { audio: true, video: true }]],
    ['the screen', ['screen', { video: true, audio: true }]],
    ['the screen by the old way', DESKTOP],
  ]) {
    const got = await asked(what);
    check(`${when}: ${name} is refused`, got !== 'given', got);
  }
};

// ---- who may listen --------------------------------------------------------------------------------
await page.waitForTimeout(500);
const early = await asked(SOUND);
check('without a press the microphone is refused', early === 'NotAllowedError', early);
await others('without a press');

// ---- record, stop, play, jump ----------------------------------------------------------------------
const one = await make('First', ['Alpha beta', 'Gamma']);
await kit.caret('Alpha');
await saved();
await record(page);
check('a strip names the note', await until(async () => (await page.locator('.voice-note').textContent()) === 'First'));
check('the microphone is open', (await live(page)) === 1);
await others('while recording');
await wait(3200);
check('the pieces are on the disk as it goes, with a note of where they belong', parts(profile).length === 2 && partBytes(profile) > 4000, `${parts(profile).length} files, ${partBytes(profile)} bytes`); // prettier-ignore
check('the time runs', /0:0[23]/.test(await page.locator('.voice-time').textContent()));
check('Insert, Recording is greyed while one runs', await (async () => {
  await page.click('.toolbar > button:has-text("Insert")');
  const off = await page.locator('[role="menu"][aria-label="Insert"] [role="menuitem"]', { hasText: 'Recording' }).isDisabled();
  await page.keyboard.press('Escape');
  return off;
})()); // prettier-ignore
await stop(page);
check('after Stop no sound track is live', (await live(page)) === 0);
const afterwards = await asked(SOUND);
check('after Stop the microphone is refused again', afterwards === 'NotAllowedError', afterwards);
await saved();
check('the recording stands where the caret was, and no word changed', shape(note(one)) === 'Alpha● beta/Gamma', shape(note(one))); // prettier-ignore
const first = only(one);
check('it is named with its day and time', /^Recording, \d{1,2} \w{3,4}, \d\d:\d\d$/.test(first.name), first.name);
const file = fileOf(profile, first.id);
check('it is in the library as a picture is', file?.kind === 'recording' && file.mime === 'audio/webm' && file.size === file.bytes.length && file.seconds > 2.5 && file.seconds < 5, JSON.stringify(file && { ...file, bytes: 0 })); // prettier-ignore
check('what was kept aside has gone', parts(profile).length === 0, parts(profile).join());
await page.keyboard.type('X');
await saved();
check('the caret did not move', shape(note(one)) === 'AlphaX● beta/Gamma', shape(note(one)));
await page.keyboard.press('Control+z');
await saved();
await page.keyboard.press('Control+z');
await saved();
check('one undo takes it back, to the letter', shape(note(one)) === 'Alpha beta/Gamma', shape(note(one)));
check('the file stays in the library', fileOf(profile, first.id) !== null);
check('and the text with it is in the history', sql("SELECT 1 FROM versions WHERE noteId = ? AND why = 'before a recording was taken out'", one).length === 1); // prettier-ignore
await page.keyboard.press('Control+y');
await saved();
check('a redo brings it back', shape(note(one)) === 'Alpha● beta/Gamma', shape(note(one)));

// ---- playing changes nothing -----------------------------------------------------------------------
await again();
page = kit.page;
await kit.open('First');
const before = kit.kept(one);
const stamp = () => `${statSync(file.path).mtimeMs} ${fileOf(profile, first.id).bytes.toString('base64')}`;
const asIs = stamp();
await page.locator('.note .rec-play').click();
check('it plays', await until(async () => (await times(page))[0] >= 1));
await page.locator('.note .rec-play').click();
await jump(page, 0.9);
check('it jumps', await until(async () => (await times(page))[0] >= 2), String(await times(page)));
await jump(page, 0);
check('and back', await until(async () => (await times(page))[0] === 0));
const speeds = [];
for (let i = 0; i < 4; i += 1) {
  await page.locator('.note .rec-speed').click();
  speeds.push(await page.locator('.note .rec-speed').textContent());
}
check('the speeds go round', speeds.join() === '1.25×,1.5×,2×,1×', speeds.join());
await wait(1200);
check('playing changes nothing in the note or the file: no save, no new version', kit.kept(one) === before && stamp() === asIs); // prettier-ignore

// ---- rename and delete -----------------------------------------------------------------------------
const more = async (row) => {
  await page.locator('.note .rec-more').first().click();
  await page.locator('.layer [role="menuitem"]', { hasText: row }).click();
};
await more('Rename');
await page.getByLabel('Name of the recording').fill('Class on भारत');
await page.keyboard.press('Enter');
await saved();
check('Rename changes only the name', only(one).name === 'Class on भारत' && only(one).id === first.id && shape(note(one)) === 'Alpha● beta/Gamma'); // prettier-ignore
check('and the player shows it', (await page.locator('.note .rec-name').textContent()) === 'Class on भारत');
await page.keyboard.press('Control+z');
await saved();
check('one undo gives the old name back', only(one).name === first.name);
await more('Delete');
await saved();
check('Delete takes it out of the note, never out of the library', recordingsIn(note(one)).length === 0 && fileOf(profile, first.id) !== null); // prettier-ignore
await page.keyboard.press('Control+z');
await saved();
check('and one undo brings it back', only(one)?.id === first.id);

// The history shows the older text, with its recording: it plays, and has no menu that would do nothing.
await page.keyboard.press('Control+k');
await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Note options' }).click();
await page.locator('.layer [role="menuitem"]', { hasText: 'History' }).click();
await page.locator('.reading .rec').first().waitFor();
check('in the history the player has no ⋯', !(await page.locator('.reading .rec-more').first().isVisible()));
await page.keyboard.press('Escape');

// ---- throw away ------------------------------------------------------------------------------------
const two = await make('Second', ['Delta']);
await kit.caret('Delta');
const files = () => sql('SELECT count(*) AS n FROM files')[0].n;
const had = files();
await record(page);
await wait(1500);
await press(page, 'Throw away');
check('"Throw away" asks', (await page.locator('.voice-ask').count()) === 1);
await page.keyboard.press('Escape');
check('Escape keeps recording', (await page.locator('.voice-ask').count()) === 0 && (await live(page)) === 1);
await press(page, 'Throw away');
await press(page, 'Throw away');
await page.locator('.voice-strip').waitFor({ state: 'detached' });
await saved();
check('thrown away: nothing in the note, nothing kept, no file', shape(note(two)) === 'Delta' && parts(profile).length === 0 && files() === had, `${parts(profile)}`); // prettier-ignore
check('after Throw away no sound track is live', (await live(page)) === 0);

// ---- another note is opened ------------------------------------------------------------------------
await record(page);
await wait(1200);
const three = await make('Third', ['Epsilon']);
const stayed = kit.kept(three);
check(
  'the strip stays and names its note',
  await until(async () => (await page.locator('.voice-note').textContent()) === 'Second'),
);
await page.keyboard.press('Control+1');
await wait(300);
check('also on Home', (await page.locator('.voice-strip').count()) === 1);
// A short message never lies over "Pause" and "Stop", in a small window either.
for (const width of [683, 1360]) {
  await kit.app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 760), width);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('.toast')?.remove());
  const clear = await page.evaluate(() => {
    const strip = document.querySelector('.voice').getBoundingClientRect();
    // As Toast.tsx draws one.
    const toast = document.querySelector('.window').appendChild(document.createElement('div'));
    toast.className = 'toast';
    toast.innerHTML = '<span>You can bring them in later: Settings, Import and export.</span>';
    const at = toast.getBoundingClientRect();
    toast.remove();
    return { free: at.bottom <= strip.top, seen: at.top >= 0 && at.height > 20, by: Math.round(strip.top - at.bottom) };
  });
  check(`at ${width} px a short message stands above the recorder`, clear.free && clear.seen, JSON.stringify(clear));
}
await kit.open('Third');
await stop(page);
await saved();
check('it goes to the end of its own note', shape(note(two)) === 'Delta/●', shape(note(two)));
check('the other note is as it was', kit.kept(three) === stayed);
check('and a word says where it is', (await page.locator('.toast').textContent()).includes('Second'));

// ---- pause -----------------------------------------------------------------------------------------
await kit.caret('Epsilon');
await record(page);
await wait(1200);
await press(page, 'Pause');
const held = await page.locator('.voice-time').textContent();
await wait(1500);
check('while paused the time stands', (await page.locator('.voice-time').textContent()) === held);
await press(page, 'Resume');
await wait(1200);
await stop(page);
await saved();
const paused = fileOf(profile, only(three).id);
check('what was paused is not in it', paused.seconds > 2 && paused.seconds < 3.5, String(paused.seconds));

// ---- a Hindi word being composed -------------------------------------------------------------------
await realFocus(page);
const hindi = await make('Hindi', ['शब्द ']);
await kit.caret('शब्द ');
const cdp = await kit.app.context().newCDPSession(page);
const compose = (text) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); // prettier-ignore
await record(page);
await wait(1200);
await compose('र');
await compose('रा');
await press(page, 'Stop');
await wait(900);
await compose('राज्य');
await cdp.send('Input.insertText', { text: 'राज्य' });
await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 });
await page.keyboard.type('x');
await saved();
const written = shape(note(hindi)).normalize('NFC');
check('Stop does not end a word that is being composed, nor move the caret', written.replace('●', '') === 'शब्द राज्यx' && recordingsIn(note(hindi)).length === 1, written); // prettier-ignore

// ---- places a recording cannot stand ---------------------------------------------------------------
const places = await kit.note('Places', [
  { type: 'codeBlock', content: [t('code')] },
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('item'))] }] },
  { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(t('cell'))] }] }] },
  p(t('end')),
]);
await kit.open('Places');
// An arrow at the very end of a cell leaves it, so the caret is put inside that word.
for (const word of ['code', 'item', 'cel']) {
  await kit.caret(word);
  await record(page);
  await wait(1100);
  await stop(page);
}
await saved();
check('in code it gets a line of its own; in a bullet and a cell it stands at the caret', shape(note(places)) === 'code/●/item●/cel●l/end', shape(note(places))); // prettier-ignore

// ---- what goes wrong -------------------------------------------------------------------------------
const four = await make('Trouble', ['Zeta']);
const said = () => page.locator('.voice-said').allTextContents().then((all) => all.join(' ')); // prettier-ignore
const closeSaid = async () => {
  while (await page.locator('.voice-said').count()) await page.locator('.voice-said .icon-btn').first().click();
};
await kit.caret('Zeta');
await record(page);
await wait(2200);
await page.evaluate(() => window.tracks.at(-1).dispatchEvent(new Event('ended')));
await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 });
await saved();
check('the microphone pulled out: what was recorded is in the note', recordingsIn(note(four)).length === 1);
check('and the strip says what happened', (await said()).includes('The microphone was taken away') && (await said()).includes('Trouble'), await said()); // prettier-ignore
check('no sound track is live then', (await live(page)) === 0);
await closeSaid();
await record(page);
await wait(2200);
await kit.app.evaluate(({ powerMonitor }) => powerMonitor.emit('suspend'));
await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 });
await saved();
check('the computer sleeps: what was recorded is in the note, and the strip says so', recordingsIn(note(four)).length === 2 && (await said()).includes('went to sleep') && (await live(page)) === 0, await said()); // prettier-ignore
await closeSaid();

for (const [name, words] of [
  ['NotFoundError', 'No microphone was found.'],
  ['NotAllowedError', 'Windows Settings, Privacy, Microphone'],
  ['NotReadableError', 'Windows Settings, Privacy, Microphone'],
]) {
  await page.evaluate((name) => {
    window.real ??= navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('made up', name));
  }, name);
  await page.click('.toolbar > button:has-text("Insert")');
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Recording$/ }).click();
  await page.locator('.voice-said').waitFor();
  check(`no microphone (${name}): it is said`, (await said()).includes(words), await said());
  await closeSaid();
}
check('and nothing is kept aside, nothing new in the note', parts(profile).length === 0 && recordingsIn(note(four)).length === 2); // prettier-ignore
await page.evaluate(() => (navigator.mediaDevices.getUserMedia = window.real));
check('the microphone is refused after that too', (await asked(SOUND)) === 'NotAllowedError');

// ---- the helper is told no sound -------------------------------------------------------------------
await kit.ready();
await kit.open('Trouble');
await page.keyboard.press('Control+j');
await kit.box().waitFor();
const line = await kit.line();
await kit.button('Explain').click();
await kit.answered();
const sent = kit.ai.words(kit.ai.asked().at(-1));
check('of a note with recordings only its words go', JSON.stringify(sent.filter((x) => !x.startsWith('Title'))).replace(/\\n/g, '').trim() === '["Zeta"]', JSON.stringify(sent)); // prettier-ignore
check('and the line says so', /1 word/.test(line) && !/record|sound/i.test(line), line);
check('nothing of a sound is in the request', !/audio|webm|inlineData/i.test(JSON.stringify(kit.ai.asked().at(-1))));
await kit.shut();

await kit.note('Closed early', [p(t('another'))]);
// ---- a new note with nothing in it -----------------------------------------------------------------
await page.locator('.side-label', { hasText: /^Notes$/ }).click();
const known = new Set(sql('SELECT id FROM notes').map((n) => n.id));
await page.keyboard.press('Control+n');
await wait(500);
await record(page);
await wait(1500);
await kit.open('Closed early');
await stop(page);
await wait(600);
const [fresh] = sql('SELECT id, doc, trashedAt FROM notes').filter((n) => !known.has(n.id));
check('a new note left while it records is not put away, and gets the recording', Boolean(fresh) && fresh.trashedAt === null && recordingsIn(JSON.parse(fresh.doc)).length === 1, JSON.stringify(fresh)); // prettier-ignore

// ---- closing the window ----------------------------------------------------------------------------
const five = await make('Closed', ['Eta']);
await kit.caret('Eta');
await record(page);
await wait(2500);
const gone = new Promise((done) => kit.app.process().once('exit', done));
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => undefined);
await gone;
check('closing the window keeps the recording in its note', recordingsIn(note(five)).length === 1 && parts(profile).length === 0, `${shape(note(five))} ${parts(profile)}`); // prettier-ignore

// ---- Aven is killed --------------------------------------------------------------------------------
await again();
page = kit.page;
const six = await make('Killed', ['Theta']);
await kit.caret('Theta');
await record(page);
await wait(4300);
const pid = await kit.app.evaluate(() => process.pid);
const size = partBytes(profile);
process.kill(pid, 'SIGKILL');
const alive = () => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
await until(() => !alive(), 10_000);
check('killed while recording: the pieces are on the disk', size > 8000 && partBytes(profile) >= size && recordingsIn(note(six)).length === 0, `${size} bytes`); // prettier-ignore
await kit.app.close().catch(() => undefined);
await kit.again().catch(() => undefined);
page = kit.page;
await watchTracks(page);
await page.locator('.voice-said').waitFor({ timeout: 15_000 });
const told = await said();
check('at the start it says which recording was not finished, and where it is', /A recording of \d{1,2} \w+ was not finished\. It is kept in the note “Killed”/.test(told), told); // prettier-ignore
await until(() => parts(profile).length === 0);
check('it is in the note, and what was kept aside has gone', recordingsIn(note(six)).length === 1 && parts(profile).length === 0, shape(note(six))); // prettier-ignore
await kit.open('Killed');
await page.locator('.note .rec-play').click();
check('and plays', await until(async () => (await times(page))[0] >= 1), String(await times(page)));
check('its length is found from the sound', (await times(page))[1] >= 3, String(await times(page)));
await closeSaid();
await again();
page = kit.page;
check('a next start says nothing and adds nothing', (await page.locator('.voice').count()) === 0 && recordingsIn(note(six)).length === 1); // prettier-ignore

// ---- Windows says no, and it works all the same ----------------------------------------------------
process.env.AVEN_TEST_SHUT = '1';
await again();
page = kit.page;
await kit.open('Closed early');
await page.locator('.note p').first().click();
const count = recordingsIn(note(sql("SELECT id FROM notes WHERE title = 'Closed early'")[0].id)).length;
await record(page);
check('where Windows says no, the strip says where to allow it', (await said()).includes('Windows Settings, Privacy, Microphone'), await said()); // prettier-ignore
await wait(1500);
await stop(page);
await saved();
check('and records all the same what it is given', recordingsIn(note(sql("SELECT id FROM notes WHERE title = 'Closed early'")[0].id)).length === count + 1 && (await page.locator('.voice').count()) === 0); // prettier-ignore
delete process.env.AVEN_TEST_SHUT;

check('the library is sound', ask(profile, 'PRAGMA integrity_check')[0].integrity_check === 'ok');
await kit.end();
