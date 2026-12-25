/* Made-up slides for the tests of reading pictures: a page of HTML, then a screenshot of it, made by the app under
   test in a window that is not on any screen. Nothing of it comes from the web: the Hindi letters are the app's own. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const fonts = path.dirname(createRequire(import.meta.url).resolve('@fontsource/noto-sans-devanagari/package.json'));
const face = (weight) =>
  `@font-face{font-family:Slide;font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(
    path.join(fonts, 'files', `noto-sans-devanagari-devanagari-${weight}-normal.woff2`),
  ).toString('base64')})}`;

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

const html = ({ title, lines }) => `<meta charset="utf-8"><style>${face(400)}${face(700)}
  body{margin:0;padding:40px 60px;font-family:Arial,Slide,sans-serif;background:#fff;color:#111}
  h1{font-size:44px;margin:0 0 24px}li{font-size:30px;line-height:1.8}</style>
  <h1>${title}</h1><ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul>`;

/** The screenshot of one slide, as PNG. */
export async function slide(app, what, size = [1100, 620]) {
  const data = await app.evaluate(
    async ({ BrowserWindow }, [page, [width, height]]) => {
      const win = new BrowserWindow({ show: false, width, height, webPreferences: { offscreen: true } });
      try {
        await win.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`);
        // Each of the slide's own fonts, whether anything was laid out with it yet or not: a picture taken before
        // the bold Hindi letters had come showed empty boxes in the heading, on a machine with no other Hindi font.
        await win.webContents.executeJavaScript('Promise.all([...document.fonts].map((f) => f.load())).then(() => 1)');
        win.webContents.debugger.attach();
        const shot = await win.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' });
        return shot.data;
      } finally {
        win.destroy();
      }
    },
    [html(what), size],
  );
  return Buffer.from(data, 'base64');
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
