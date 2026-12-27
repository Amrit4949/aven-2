/* Reads a PDF for the tests, with MuPDF's own reader (a package for the tests only, never shipped): the words in the
   order they stand, where each sign stands on its page, what the file says about itself, and pictures of its pages.
   MuPDF, unlike the reader the plan names (pdfjs), reads Hindi as it was written: it takes the words that the PDF
   gives for each cluster of signs. Now and then it gives the sign of a cluster twice; both sides are compared with
   such a repeat taken out. */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as mupdf from 'mupdf';

const MM = 72 / 25.4;
/** Every line of words stands inside this: 18 mm from the paper's edges, give or take a point. */
export const INSIDE = 18 * MM - 1.5;
/** The number at the foot stands in the margin below. */
const isNumber = (line, height) => /^\d+$/.test(line.text.trim()) && line.y0 > height - INSIDE - 2;

export function readPdf(bytes) {
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
  const pages = [];
  /** The names of the letter shapes that Hindi signs are drawn with. */
  const hindi = new Set();
  for (let i = 0; i < doc.countPages(); i += 1) {
    const page = doc.loadPage(i);
    const [x0, y0, x1, y1] = page.getBounds();
    const lines = [];
    let line = null;
    page.toStructuredText('preserve-whitespace').walk({
      beginLine() {
        line = { text: '', x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      },
      onChar(c, _origin, font, _size, q) {
        line.text += c;
        if (/\p{Script=Devanagari}/u.test(c)) hindi.add(font.getName());
        if (!c.trim()) return;
        line.x0 = Math.min(line.x0, q[0], q[4]);
        line.x1 = Math.max(line.x1, q[2], q[6]);
        line.y0 = Math.min(line.y0, q[1], q[3]);
        line.y1 = Math.max(line.y1, q[5], q[7]);
      },
      endLine() {
        if (line.text.trim()) lines.push(line);
      },
    });
    pages.push({ width: x1 - x0, height: y1 - y0, lines });
  }
  const meta = Object.fromEntries(
    ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'].map((k) => [k, doc.getMetaData(`info:${k}`) ?? '']), // prettier-ignore
  );
  return { pages, meta, hindi: [...hindi] };
}

/** Letters, signs and figures only, with a sign given twice taken once. */
export const letters = (text) =>
  (text.normalize('NFC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('').replace(/(\p{M}+)\1+/gu, '$1');
/** The words of a text, each as `letters` gives it. */
export const wordsOf = (text) =>
  (text.normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map(letters).filter(Boolean);

/** All the words of the pages in one row, without the numbers at the foot. */
export const textOf = (pdf) =>
  letters(pdf.pages.flatMap((p) => p.lines.filter((l) => !isNumber(l, p.height)).map((l) => l.text)).join(' '));

/** The first of these words that is not in the pages after the one before it; null if all are there in order. */
export function missing(pdf, words) {
  const all = textOf(pdf);
  let at = 0;
  for (const word of words) {
    const found = all.indexOf(word, at);
    if (found < 0) return word;
    at = found + word.length;
  }
  return null;
}

/** How many lines reach outside the room between the margins: a line cut at the edge of a page. */
export function cut(pdf) {
  return pdf.pages.reduce(
    (n, p) =>
      n +
      p.lines.filter(
        (l) =>
          !isNumber(l, p.height) &&
          (l.x0 < INSIDE || l.x1 > p.width - INSIDE || l.y0 < INSIDE - 2 || l.y1 > p.height - INSIDE + 2),
      ).length,
    0,
  );
}

/** Pictures of the pages into this folder, to be looked at. */
export function pictures(bytes, folder, name, most = 20, scale = 1.5) {
  mkdirSync(folder, { recursive: true });
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
  const out = [];
  for (let i = 0; i < Math.min(doc.countPages(), most); i += 1) {
    const pix = doc.loadPage(i).toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
    const file = path.join(folder, `${name}-${String(i + 1).padStart(2, '0')}.png`);
    writeFileSync(file, pix.asPNG());
    out.push(file);
  }
  return out;
}

/** The dots of one page: how many are drawn in the margins (but the foot's number), and how many have a colour. */
export function dots(bytes, at) {
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
  const pix = doc.loadPage(at).toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, true);
  const [width, height, n, stride] = [pix.getWidth(), pix.getHeight(), pix.getNumberOfComponents(), pix.getStride()];
  const data = pix.getPixels();
  const margin = 17 * MM;
  let outside = 0;
  let colour = 0;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * stride + x * n;
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r > 250 && g > 250 && b > 250) continue;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 24) colour += 1;
      // The page's number stands in the middle of the foot; a pen's tick may stand up to 8 mm left of the words.
      const atFoot = y > height - margin && Math.abs(x - width / 2) < 40;
      if ((y < margin || y > height - margin || x < 10 * MM - 1 || x > width - 10 * MM + 1) && !atFoot) outside += 1;
    }
  return { outside, colour };
}
