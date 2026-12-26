/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realPaste.mjs`. It brings
   a copy of it into a scratch library and asks the helper about each live note, with the small server on this
   computer in Google's place: nothing of the notes goes anywhere else. It prints numbers and fixed words only: no
   title, no word, no id, no path and no address, not even when something goes wrong. The folder is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { clean } from './app.mjs';
import { startHelper } from './helperKit.mjs';

const from = process.env.REAL_NOTES;
const say = (line) => process.stdout.write(`${line}\n`);
if (!from || !existsSync(from)) {
  say('REAL_NOTES is not set: passed over');
  process.exit(0);
}
// The words of an error may name a file or a note: only its kind is ever said.
for (const kind of ['uncaughtException', 'unhandledRejection']) {
  process.removeAllListeners(kind);
  process.on(kind, (e) => {
    say(`it went wrong outside a step (${e instanceof Error ? e.name : 'error'})\n1 BAD`);
    process.exit(1);
  });
}

let bad = 0;
let doing = 'starting Aven';
const wrong = (what) => {
  bad += 1;
  say(`  BAD: ${what}`);
};
let kit = null;
let log = '';
const yes = (ok) => (ok ? 'yes' : 'NO');
try {
  const { letters, holds, visible } = await tsImport('../../src/shared/legacy/check.ts', import.meta.url);
  const { writeMarkdown } = await tsImport('../../src/shared/markdown/write.ts', import.meta.url);
  const { countWords } = await tsImport('../../src/shared/doc/read.ts', import.meta.url);
  const net = [];
  kit = await startHelper({ args: net });
  log = path.join(kit.root, 'net.json');
  net.push(`--log-net-log=${log}`);
  await kit.again(); // with the log on
  const { ai, root, wait } = kit;
  const { page, app } = kit;

  doing = 'copying the folder';
  const folder = path.join(root, 'Aven Notes');
  mkdirSync(path.join(folder, 'notes'), { recursive: true });
  for (const name of readdirSync(from)) {
    const file = path.join(from, name);
    const inside = statSync(file).isDirectory();
    if (inside && ['notes', 'ink', 'attachments'].includes(name))
      cpSync(file, path.join(folder, name), { recursive: true });
    else if (!inside && /\.md$/i.test(name)) cpSync(file, path.join(folder, 'notes', name));
    else if (!inside && /\.json$/i.test(name)) cpSync(file, path.join(folder, name));
  }
  doing = 'bringing the notes in';
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await kit.settings('Import and export');
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');

  doing = 'keeping a made-up key';
  await kit.ready();
  await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore

  const notes = kit.sql('SELECT id, title FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}`);

  const all = (doc, type) => {
    const out = [];
    const visit = (n) => {
      if (n.type === type) out.push(n);
      (n.content ?? []).forEach(visit);
    };
    visit(doc);
    return out;
  };
  /** A note without its ids and what is only said when it is not the usual; empty lines at the end left out. */
  const bare = (node) => {
    const usual = {
      colspan: 1,
      rowspan: 1,
      folded: false,
      target: '_blank',
      rel: 'noopener noreferrer nofollow',
      start: 1,
    };
    const attrs = Object.entries(node.attrs ?? {})
      .filter(([k, v]) => k !== 'bid' && k !== 'open' && v !== null && v !== '' && v !== usual[k])
      .sort();
    const marks = (node.marks ?? []).map(bare).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    return [node.type, attrs, marks, node.text ?? '', (node.content ?? []).map(bare)];
  };
  const ended = (doc) => {
    const blocks = [...doc.content];
    while (blocks.at(-1)?.type === 'paragraph' && !blocks.at(-1).content) blocks.pop();
    return blocks;
  };
  const shape = (doc) => JSON.stringify(ended(doc).map(bare));
  const docOf = (id) => JSON.parse(kit.one('SELECT doc FROM notes WHERE id = ?', id).doc);

  /** What one reads of the whole note with its answers closed, walked here by hand: nothing of Aven's writer. With
      `signs`, also the kind of a callout and the language of code, which their Markdown writes out. */
  const read = (n, signs = false) => {
    if (n.type === 'text') return n.text;
    if (n.type === 'noteLink') return ` ${n.attrs.label ?? n.attrs.title ?? ''} `;
    if (n.type === 'picture') return ` ${n.attrs?.caption ?? ''} `;
    if (['drawing', 'attachment', 'recording', 'detailsContent'].includes(n.type)) return ' ';
    const kind = n.type === 'callout' ? `${n.attrs?.kind ?? 'note'} ` : n.type === 'codeBlock' ? `${n.attrs?.language ?? ''} ` : ''; // prettier-ignore
    const inline = ['paragraph', 'heading', 'detailsSummary', 'codeBlock'].includes(n.type);
    return `${signs ? kind : ''}${(n.content ?? []).map((c) => read(c, signs)).join(inline ? '' : '\n')}\n`;
  };
  /** The sent Markdown without the signs that hold letters or figures: list numbers, ticks, colours, line breaks. */
  const signless = (md) =>
    md
      .replace(/^((?:> ?| )*)\d{1,9}\. /gm, '$1')
      .replace(/^((?:> ?| )*)- \[[ x]\]/gm, '$1')
      .replace(/(?<!\\)(==\{(green|blue)\}|\^\^\{sub\})/g, '')
      .replace(/<br>/g, ' ')
      .replace(/\[!(note|tip|warning|question)\]/g, '$1');

  let echo = null; // what the server answers; null: the words it was sent
  ai.answer = (request) => {
    const parts = ai.words(request);
    const text = echo ?? parts.filter((x) => !/^(Title of the note|Question): /.test(x)).join('\n\n');
    return { pieces: [text.slice(0, 200), text.slice(200)] };
  };
  const sentText = () => {
    const parts = ai.words(ai.asked().at(-1));
    return { parts, title: parts.find((x) => x.startsWith('Title of the note: ')), text: parts.filter((x) => !/^(Title of the note|Question): /.test(x)) }; // prettier-ignore
  };

  const box = kit.box();
  const boxLine = async () => (await kit.line()) ?? '';
  const number = (line) => Number((/([\d,]+) (?:chosen )?words?/.exec(line)?.[1] ?? '-1').replaceAll(',', ''));
  const open = async (id) => {
    if (await box.count()) await kit.shut();
    await page.locator(`.list-row[data-note="${id}"]`).click();
    await wait(700);
  };
  const openBox = async () => {
    await page.keyboard.press('Control+j');
    await box.waitFor();
  };
  const undo = async () => {
    await page.locator('.note-scroll .note').focus();
    await page.keyboard.press('Control+z');
    await kit.saved();
  };
  const job = async (name) => {
    await kit.button(name).click();
    await kit.answered();
  };
  /** Chooses the whole of the first paragraph in sight that holds words and nothing else. */
  const chooseBlock = () =>
    page.evaluate(() => {
      const note = document.querySelector('.note-scroll .note');
      note.focus();
      for (const p of note.querySelectorAll('p')) {
        if (p.querySelector('.pic, .file, [data-type]') || !p.offsetParent || p.textContent.trim().length < 3) continue;
        p.scrollIntoView({ block: 'center' });
        getSelection().setBaseAndExtent(p, 0, p, p.childNodes.length);
        // As it is seen: a line break parts two words.
        return p.innerText;
      }
      return null;
    });

  let n = 0;
  for (const { id, title } of notes) {
    n += 1;
    doing = `note ${n}: asking about the whole`;
    await open(id);
    const doc = docOf(id);
    const kept = () =>
      JSON.stringify([kit.stored(id), kit.one('SELECT count(*) AS n FROM versions WHERE noteId = ?', id)]);
    const untouched = kept();
    const expected = read(doc);
    const answers = all(doc, 'details').length;
    await openBox();
    const line = await boxLine();
    if (!letters(expected)) {
      say(`note ${n}: no words to send; its jobs are greyed ${yes(await kit.button('Explain').isDisabled())}`);
      await kit.shut();
      continue;
    }
    await job('Explain');
    const whole = sentText();
    const exact = letters(signless(whole.text.join('\n'))) === letters(read(doc, true));
    const named = title.trim() ? whole.title === `Title of the note: ${title.trim()}` : whole.title === undefined;
    const counted = number(line) === countWords(expected);
    const left = answers ? line.includes('hidden answer') : !line.includes('hidden answer');
    say(
      `note ${n}: ${Math.round(JSON.stringify(doc).length / 1000)} KB; whole: sent exactly what one reads ${yes(exact)}, title ${yes(named)}, parts ${whole.parts.length}, word count of the box right ${yes(counted)}, hidden answers ${answers} left out and said ${yes(left)}`,
    );
    if (!exact || !named || !left) wrong('what was sent is not what the box says');
    if (!counted) wrong('the count in the box is off');
    await kit.shut();
    await wait(600);
    if (kept() !== untouched) wrong('opening, asking and closing changed the note');

    doing = `note ${n}: inserting and replacing the whole`;
    const was = shape(doc);
    await openBox();
    await job('Explain');
    await kit.button('Insert below').click();
    await kit.saved();
    const grew = letters(visible(docOf(id))).length > letters(visible(doc)).length;
    await undo();
    const same = shape(docOf(id)) === was;
    say(`  insert below the whole: went in ${yes(grew)}, one undo the same ${yes(same)}`);
    if (!grew || !same) wrong('insert and undo');
    await openBox();
    await job('Correct');
    const replace = kit.button('Replace');
    if (await replace.isDisabled()) {
      say('  replace the whole: greyed (something there an answer cannot carry)');
      await kit.shut();
    } else {
      await replace.click();
      await kit.saved();
      const stayed = shape(docOf(id)) === was;
      await undo();
      const back = shape(docOf(id)) === was;
      say(`  replace the whole by its own words: the same ${yes(stayed)}, one undo the same ${yes(back)}`);
      if (!stayed || !back) wrong('replace and undo');
    }

    doing = `note ${n}: one block`;
    const block = await chooseBlock();
    if (block === null) say('  one block: none in sight holds only words');
    else {
      await wait(200);
      await openBox();
      const blockLine = await boxLine();
      await job('Correct');
      const sent = sentText();
      const only = sent.parts.length === 1 && letters(signless(sent.parts[0])) === letters(block);
      const said = blockLine.includes('chosen word') && number(blockLine) === countWords(block);
      say(`  one block: sent exactly the block ${yes(only)}, the box says chosen words ${yes(said)}`);
      if (!only) wrong('more or less than the block was sent');
      if (!said) wrong('the count of the chosen words is off');
      await kit.button('Insert below').click();
      await kit.saved();
      const inGrew = letters(visible(docOf(id))).length > letters(visible(doc)).length;
      await undo();
      const inSame = shape(docOf(id)) === was;
      say(`  insert below the block: went in ${yes(inGrew)}, one undo the same ${yes(inSame)}`);
      if (!inGrew || !inSame) wrong('insert and undo');
      await chooseBlock();
      await wait(200);
      await openBox();
      await job('Correct');
      if (await kit.button('Replace').isDisabled()) {
        say('  replace the block: greyed (something there an answer cannot carry)');
        await kit.shut();
      } else {
        await kit.button('Replace').click();
        await kit.saved();
        const stayed = shape(docOf(id)) === was;
        await undo();
        const back = shape(docOf(id)) === was;
        say(`  replace the block by its own words: the same ${yes(stayed)}, one undo the same ${yes(back)}`);
        if (!stayed || !back) wrong('replace and undo');
      }
    }

    doing = `note ${n}: an answer like the note`;
    await page.locator('.note-scroll .note').focus();
    // Past the fifth of a second in which the editor puts a choice back that jumps to the start of a note.
    await wait(400);
    await page.keyboard.press('ArrowLeft'); // no words are chosen: the whole note again
    echo = writeMarkdown(doc, { file: () => null, note: () => null });
    const before = ended(doc).length;
    await openBox();
    if (!(await boxLine()).includes('this whole note'))
      wrong('words stayed chosen: the box is not about the whole note');
    await job('Explain');
    await kit.button('Insert below').click();
    await kit.saved();
    // Here the hidden parts count too: the Drive copy writes them, and they go in.
    const own = all(doc, 'detailsContent').map((c) => read({ type: 'doc', content: c.content })).join(''); // prettier-ignore
    const wanted = [...letters(expected + own)].sort().join('');
    const got = [...letters(visible({ type: 'doc', content: docOf(id).content.slice(before) }))].sort().join('');
    // Hidden parts stand elsewhere in the writer's order than here: every letter is counted, and the lines in order.
    const lines = expected.split('\n').map(letters).filter(Boolean);
    const inserted = letters(visible({ type: 'doc', content: docOf(id).content.slice(before) }));
    const none = holds(got, wanted) && lines.every((l) => holds(inserted, l));
    echo = null;
    await undo();
    const again = shape(docOf(id)) === was;
    say(`  an answer in Markdown like the note's own: no letter lost ${yes(none)}, one undo the same ${yes(again)}`);
    if (!none || !again) wrong('an answer lost letters, or undo did not bring the note back');

    doing = `note ${n}: questions`;
    const sentences = [...new Set(expected.split(/[.?!।\n]+/).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 12))].slice(0, 8); // prettier-ignore
    if (sentences.length < 2) {
      say('  questions: too few sentences to make any');
      continue;
    }
    const pick = (i) => sentences[i % sentences.length];
    for (const exam of ['prelims', 'mains']) {
      const asked = [0, 1].map((i) =>
        exam === 'prelims'
          ? {
              question: pick(i * 4),
              options: [pick(i * 4 + 1), pick(i * 4 + 2), pick(i * 4 + 3), pick(i)],
              right: 1,
              reason: pick(i + 2),
            }
          : { question: pick(i * 3), answer: pick(i * 3 + 1), reason: pick(i * 3 + 2) },
      );
      echo = JSON.stringify(asked);
      await page.locator('.note-scroll .note').focus();
      await openBox();
      await kit.button('Make questions').click();
      if (exam === 'mains') await kit.box().getByRole('radio', { name: 'Mains' }).click();
      await job('Make');
      await kit.button('Insert below').click();
      await kit.saved();
      const put = docOf(id).content.slice(before);
      const text = letters(visible({ type: 'doc', content: put }));
      const whole = asked.flatMap((q) => Object.values(q).flat()).filter((v) => typeof v === 'string').every((v) => holds(text, letters(v))); // prettier-ignore
      const boxes = put.filter((b) => b.type === 'details').length;
      echo = null;
      await undo();
      const back = shape(docOf(id)) === was;
      say(
        `  ${exam} questions of its sentences: hidden answers ${boxes}, no letter lost ${yes(whole)}, one undo the same ${yes(back)}`,
      );
      if (boxes !== 2 || !whole || !back) wrong('questions lost letters, or undo did not bring the note back');
    }
  }

  doing = 'ending';
  if (await box.count()) await kit.shut();
  const errors = kit.trouble.filter((l) => !l.includes('Failed to load resource')).length;
  say(`errors in the window: ${errors}`);
  if (errors) bad += 1;
  await app.close();
  await new Promise((r) => {
    setTimeout(r, 500);
  });
  const asked = [...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1]);
  const elsewhere = asked.filter((u) => !u.startsWith(ai.url)).length;
  say(`addresses asked of anything but the small server: ${elsewhere}; questions the server had: ${ai.asked().length}`);
  if (elsewhere) bad += 1;
  if (!ai.asked().length) wrong('the server was asked nothing');
  await ai.close();
} catch (e) {
  // The words of an error may name a file or a note.
  bad += 1;
  say(`it went wrong while ${doing} (${e instanceof Error ? e.name : 'error'})`);
  await kit?.app.close().catch(() => undefined);
  await kit?.ai.close().catch(() => undefined);
} finally {
  if (kit) clean(kit.root);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
