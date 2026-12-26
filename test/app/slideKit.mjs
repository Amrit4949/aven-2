/* Made-up slides for the tests of reading pictures: a page of HTML, then a screenshot of it, made by the app under
   test in a window that is not on any screen. Nothing of it comes from the web: the Hindi letters are the app's own. */
import { fork } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { clean, scratch } from './app.mjs';

const fonts = path.dirname(createRequire(import.meta.url).resolve('@fontsource/noto-sans-devanagari/package.json'));
/* The app's own letters for both scripts, and no others: what a machine has of its own must not decide how a
   slide looks. */
const RANGES = {
  devanagari: 'U+0900-097F,U+200C-200D,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF',
  latin: 'U+0000-024F,U+2000-206F',
};
const face = (weight) =>
  Object.entries(RANGES)
    .map(([script, range]) => {
      const file = path.join(fonts, 'files', `noto-sans-devanagari-${script}-${weight}-normal.woff2`);
      const data = readFileSync(file).toString('base64');
      return `@font-face{font-family:Slide;font-weight:${weight};unicode-range:${range};src:url(data:font/woff2;base64,${data})}`;
    })
    .join('');

/* Each with the words that must be found on it. All made up. */
export const SLIDES = {
  english: {
    title: 'Fundamental Rights',
    lines: ['Equality before the law', 'Freedom of speech and expression', 'Protection against exploitation'],
    words: ['fundamental', 'rights', 'equality', 'freedom', 'speech', 'expression', 'protection', 'exploitation'],
  },
  hindi: {
    title: 'मौलिक अधिकार',
    lines: ['समानता का अधिकार', 'स्वतंत्रता का अधिकार', 'शोषण के विरुद्ध अधिकार', '०७ अनुच्छेद पर विचार'],
    words: ['मौलिक', 'अधिकार', 'समानता', 'स्वतंत्रता', 'शोषण', 'विरुद्ध', '०७', 'अनुच्छेद', 'विचार'],
  },
  both: {
    title: 'Panchayati Raj पंचायती राज',
    lines: ['Three tiers तीन स्तर', 'Gram Sabha ग्राम सभा', 'Reservation आरक्षण for women'],
    words: ['panchayati', 'पंचायती', 'tiers', 'स्तर', 'sabha', 'ग्राम', 'reservation', 'आरक्षण', 'women'],
  },
};

const html = ({ title, lines, size = 30 }) => `<meta charset="utf-8"><style>${face(400)}${face(700)}
  body{margin:0;padding:40px 60px;font-family:Slide;background:#fff;color:#111}
  h1{font-size:44px;margin:0 0 24px}li{font-size:${size}px;line-height:1.8}</style>
  <h1>${title}</h1><ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul>`;

/** The screenshot of one slide, as PNG. */
export async function slide(app, what, size = [1100, 620]) {
  const { png, drawn } = await app.evaluate(
    async ({ BrowserWindow }, [page, [width, height]]) => {
      const win = new BrowserWindow({ show: false, width, height, webPreferences: { offscreen: true } });
      try {
        await win.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`);
        // Each of the slide's own fonts, whether anything was laid out with it yet or not: a picture taken before
        // the bold Hindi letters had come showed empty boxes in the heading, on a machine with no other Hindi font.
        await win.webContents.executeJavaScript('Promise.all([...document.fonts].map((f) => f.load())).then(() => 1)');
        const ask = (method, params) => win.webContents.debugger.sendCommand(method, params);
        win.webContents.debugger.attach();
        const shot = await ask('Page.captureScreenshot', { format: 'png' });
        // Which fonts drew the heading and the lines: any but the slide's own, and the picture is not the slide.
        await ask('DOM.enable');
        await ask('CSS.enable');
        const { root } = await ask('DOM.getDocument');
        const drawn = [];
        for (const selector of ['h1', 'ul li']) {
          const { nodeId } = await ask('DOM.querySelector', { nodeId: root.nodeId, selector });
          const used = await ask('CSS.getPlatformFontsForNode', { nodeId });
          drawn.push(...used.fonts.map((f) => `${selector} ${f.familyName} ${f.isCustomFont ? 'own' : 'machine'}`));
        }
        return { png: shot.data, drawn };
      } finally {
        win.destroy();
      }
    },
    [html(what), size],
  );
  const theirs = drawn.filter((f) => !f.endsWith(' own'));
  if (theirs.length || !drawn.length) throw new Error(`the slide was drawn with other letters: ${drawn.join(', ')}`);
  return Buffer.from(png, 'base64');
}

/** Puts a slide into a new note, as a picture that just came in; `more`: further fields of that note. Answers the
    ids of both. */
export async function slideNote(app, page, what, title, more = {}) {
  const png = await slide(app, what);
  return page.evaluate(
    async ([data, name, more]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const file = await window.aven.ask('file.add', [bytes, 'slide.png']);
      const picture = { type: 'picture', attrs: { id: file.id } };
      const note = await window.aven.call('createNote', [
        { title: name, doc: { type: 'doc', content: [{ type: 'paragraph', content: [picture] }] }, ...more },
      ]);
      return { note: note.id, file: file.id };
    },
    [png.toString('base64'), title, more],
  );
}

/** Which of these words do not find the note: their numbers only, never a word. */
export async function notFound(page, words, noteId) {
  return page.evaluate(
    async ([list, id]) => {
      const out = [];
      for (const [i, word] of list.entries()) {
        const { notes } = await window.aven.call('list', [{ query: word }]);
        if (notes.find((n) => n.id === id)?.found?.in !== 'picture') out.push(i + 1);
      }
      return out;
    },
    [words, noteId],
  );
}

/** What the reader makes of these pictures, one after the other, in a copy of its folder that lies away from the
    project. A picture it could not read, or never came to, has no text. */
export async function readAway(pictures) {
  const away = scratch();
  cpSync('dist/ocr', path.join(away, 'ocr'), { recursive: true });
  const files = pictures.map((png, i) => {
    const file = path.join(away, `${i}.png`);
    writeFileSync(file, png);
    return file;
  });
  writeFileSync(
    path.join(away, 'port.cjs'),
    `const { EventEmitter } = require('node:events');
     const files = ${JSON.stringify(files)};
     let at = -1;
     process.parentPort = Object.assign(new EventEmitter(), { postMessage: (a) => {
       if (!a.ready) process.send({ at, text: a.text ?? '' });
       at += 1;
       if (at < files.length) process.parentPort.emit('message', { data: { id: 'one', file: files[at] } });
       else setTimeout(() => process.exit(0), 50);
     } });`,
  );
  const alone = fork(path.join(away, 'ocr', 'reader.cjs'), [], {
    execArgv: ['--require', path.join(away, 'port.cjs')],
    cwd: away,
    silent: true,
  });
  const texts = pictures.map(() => '');
  await new Promise((done) => {
    const late = setTimeout(() => alone.kill(), 60_000 + 5000 * files.length);
    alone.on('message', (m) => {
      texts[m.at] = m.text;
    });
    alone.on('exit', () => {
      clearTimeout(late);
      setTimeout(done, 100);
    });
  });
  clean(away);
  return texts;
}
