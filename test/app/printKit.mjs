/* What the print and export tests share: a note of every kind of block, what its words are in the order they are
   printed, and the system's dialogs stood in for. All of it is made up. */
import { wordsOf } from './pdfKit.mjs';

export const call = (page, name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
export const askMain = (page, name, ...args) => page.evaluate(([n, a]) => window.aven.ask(n, a), [name, args]);

/** A made-up picture of this size, kept in the library through the window. */
export const picture = (page, width, height, name) =>
  page.evaluate(
    async ([w, h, n]) => {
      const canvas = new OffscreenCanvas(w, h);
      const ink = canvas.getContext('2d');
      ink.fillStyle = '#f7f1e3';
      ink.fillRect(0, 0, w, h);
      ink.strokeStyle = '#2b5f8a';
      ink.lineWidth = Math.max(3, w / 120);
      ink.strokeRect(w * 0.05, h * 0.03, w * 0.9, h * 0.94);
      ink.fillStyle = '#1d1d1f';
      ink.font = `${Math.round(w / 18)}px sans-serif`;
      for (let y = 1; y * (w / 9) < h - w / 12; y += 1) ink.fillText(`Made-up map, line ${y}`, w * 0.1, y * (w / 9));
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      return (await window.aven.ask('file.add', [bytes, n])).id;
    },
    [width, height, name],
  );
export const file = (page, name, text) =>
  page.evaluate(
    async ([n, t]) => (await window.aven.ask('file.add', [new TextEncoder().encode(t), n])).id,
    [name, text],
  );

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
export const p = (...content) => ({
  type: 'paragraph',
  content: content.map((c) => (typeof c === 'string' ? t(c) : c)),
});
const li = (...content) => ({ type: 'listItem', content });
const cell = (type, words) => ({ type, content: [p(words)] });
const answer = (question, ...content) => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [t(question)] },
    { type: 'detailsContent', content },
  ],
});

/** Words that stand only in answers, so that their absence can be seen. */
export const SECRET = ['zorblat', 'quuxer', 'frimble'];

/** A note with every kind of thing in it. `ids` are those of files and notes it names. */
export function everyKind(ids) {
  const long = `https://example.org/${'longpath'.repeat(30)}`;
  const rows = Array.from({ length: 70 }, (_, i) => ({
    type: 'tableRow',
    content: [cell('tableCell', `Row ${i + 1} कक्ष`), cell('tableCell', `विधेयक संख्या ${i + 1}`)],
  }));
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [t('रक्षा और राष्ट्रपति')] },
      p(
        'राष्ट्रपति भारत की सशस्त्र सेनाओं के सर्वोच्च कमांडर हैं। क्षत्रिय, ज्ञान, श्रृंखला, द्वारा, कर्तव्य, निर्वाचन, ',
        'पुनर्विचार, अनुच्छेद, उद्देशिका, स्त्री, ट्रस्ट, ह्रास, बुद्धि, शक्ति, ऋषि, ॐ, ₹५०।',
      ),
      p(
        t('Bold', { type: 'bold' }),
        t(' and a '),
        t('highlight', { type: 'highlight', attrs: { color: 'yellow' } }),
        t(' and a '),
        t('red line', { type: 'underline', attrs: { color: 'red' } }),
        t(' and a comment', { type: 'comment', attrs: { id: 'c-print' } }),
        t(' with H'),
        t('2', { type: 'subscript' }),
        t('O.'),
      ),
      p('See ', t(long, { type: 'link', attrs: { href: long } })),
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [cell('tableHeader', 'Clauseheading'), cell('tableHeader', 'शीर्षक दो')] },
          ...rows,
        ],
      },
      answer(
        'Which body advises the President?',
        p(t('The zorblat council advises.', { type: 'comment', attrs: { id: 'c-hidden' } })),
      ),
      {
        type: 'bulletList',
        content: [
          li(p('A point before the second question')),
          li(
            answer(
              'Second question, about the Council?',
              p('It is the quuxer of Article 74.'),
              answer('One inside another?', p('Yes, the frimble one.')),
            ),
          ),
        ],
      },
      { type: 'codeBlock', content: [t(`const words = '${'x'.repeat(200)}'; // the end of the line`)] },
      p('A picture ', { type: 'picture', attrs: { id: ids.map, width: 70, caption: 'Caption of the made map' } }),
      p({ type: 'picture', attrs: { id: ids.tall, width: 100, caption: 'A very tall one' } }),
      p('Heard: ', { type: 'recording', attrs: { id: ids.sound, name: 'Lecture of 22 December' } }),
      p('Kept: ', { type: 'attachment', attrs: { id: ids.paper, name: 'Syllabus outline.pdf' } }),
      p('Look at ', { type: 'noteLink', attrs: { id: ids.other, title: 'An old name' } }),
      // Nothing of these may run or be fetched: a script written as words, a script as a link, a web picture.
      p(
        '<script>window.ran = 1</script> ',
        t('not a script', { type: 'link', attrs: { href: 'javascript:window.ran=2' } }),
      ),
      p({ type: 'picture', attrs: { src: 'https://example.org/made-up.png', caption: 'Still on the web' } }),
      { type: 'callout', attrs: { kind: 'tip' }, content: [p('Remember the last line of the callout.')] },
      { type: 'blockquote', content: [p('A quotation from no one.')] },
      {
        type: 'taskList',
        content: [{ type: 'taskItem', attrs: { checked: false }, content: [p('Revise on Sunday')] }],
      },
      { type: 'drawing', attrs: { height: 260, paper: 'ruled', ink: [] } },
      p('The very last words of the note.'),
    ],
  };
}

/** The words of a note in the order they stand on the pages, under one choice for the answers. */
export function printed(doc, how, names = {}) {
  const out = [];
  const ends = [];
  const inline = (n) => {
    if (n.type === 'text') return n.text;
    if (n.type === 'picture') return ` ${n.attrs?.caption ?? ''} `;
    if (n.type === 'recording' || n.type === 'attachment') return ` ${n.attrs?.name ?? ''} `;
    if (n.type === 'noteLink') return ` ${n.attrs?.label ?? names[n.attrs?.id] ?? n.attrs?.title ?? ''} `;
    if (n.type === 'hardBreak') return ' ';
    return '';
  };
  const walk = (n, to) => {
    const c = n.content ?? [];
    if (n.type === 'details') {
      walk(c[0], to);
      if (how === 'shown') walk(c[1], to);
      else if (how === 'end') {
        const later = [];
        ends.push(later);
        walk(c[1], later);
      }
    } else if (c.some((x) => x.type === 'text' || !x.content)) to.push(c.map(inline).join(''));
    else c.forEach((x) => walk(x, to));
  };
  walk(doc, out);
  return [...out, ...ends.flat()].flatMap(wordsOf);
}

/** The system's dialog for saving answers with this path, without being shown. */
export const saveAs = (app, filePath) =>
  app.evaluate(({ dialog }, to) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: !to, filePath: to });
  }, filePath);
/** The system's dialog for a folder answers with this one. */
export const chooseFolder = (app, folder) =>
  app.evaluate(({ dialog }, to) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: !to, filePaths: to ? [to] : [] });
  }, folder);
/** Pages sent to a printer are only counted. */
export const noPrinter = (app) =>
  app.evaluate(({ app: electron }) => {
    globalThis.sent = [];
    electron.on('web-contents-created', (_e, contents) => {
      contents.print = (options, done) => {
        globalThis.sent.push(options);
        done(true);
      };
    });
  });
export const windows = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
