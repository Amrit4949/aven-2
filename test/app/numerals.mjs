/* npm run test:app: numbers on slides. Twenty made-up slides in Hindi, each with four Hindi numbers and four English
   ones among its words, at four sizes, read by the real reader in its own process. Every word must be read. A number
   the reader takes for another now and then, whatever is done: how many it reads rightly is counted, and has a floor. Nothing that was read is printed, only counts. */
import { clean, scratch, startApp } from './app.mjs';
import { readAway, slide } from './slideKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const WORDS = 'अनुच्छेद संविधान संशोधन अधिकार राज्य संसद न्यायालय आयोग पंचायत ग्राम सभा कृषि जनगणना योजना नदी पर्वत मानसून विधेयक समिति रिपोर्ट'.split(' '); // prettier-ignore
/* Hard ones: each was taken for something else on some slide while this was measured. */
const NUMBERS = ['07', 3, 53, 1951, '03', 45, 130, 33, 9, '06', 30, 2021, '04', 60, 244, 119, 7, 70, 14, 353];
const hindi = (n) => String(n).replace(/\d/g, (d) => '०१२३४५६७८९'[d]);
const slides = Array.from({ length: 20 }, (_, i) => {
  const pick = (list, k) => list[(i * 7 + k * 3) % list.length];
  // The same numbers in both scripts, never the same one twice on a slide.
  const own = [0, 1, 2, 3].map((k) => hindi(pick(NUMBERS, k)));
  const english = [4, 5, 6, 0].map((k) => String(pick(NUMBERS, k)));
  const words = Array.from({ length: 16 }, (_x, k) => WORDS[(i * 3 + k) % WORDS.length]);
  const lines = [...own, ...english].map((n, k) => {
    const line = [words[2 * k], words[2 * k + 1]];
    line.splice(k % 3, 0, n);
    return line.join(' ');
  });
  return { title: 'भारत का संविधान', lines, size: [22, 26, 30, 36][i % 4], own, english, words };
});

const profile = scratch();
const { app } = await startApp(profile);
const pictures = [];
for (const what of slides) pictures.push(await slide(app, what, [1100, 180 + Math.ceil(8 * 1.8 * what.size)]));
await app.close();
clean(profile);
const texts = await readAway(pictures);
/** How many of these stand on their slide as they were read, of how many. */
const count = (of) => {
  let right = 0;
  let all = 0;
  slides.forEach((what, i) => {
    const read = new Set(texts[i].normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u));
    for (const word of of(what)) {
      all += 1;
      if (read.has(word)) right += 1;
    }
  });
  return { right, all, told: `${right} of ${all}` };
};
const [words, english, own] = [count((s) => s.words), count((s) => s.english), count((s) => s.own)];
process.stdout.write(
  `     read rightly: words ${words.told}, English numbers ${english.told}, Hindi numbers ${own.told}\n`,
);
check('every word on twenty slides is read', words.right === words.all, words.told);
check('and nineteen in twenty of the English numbers at the least', english.right >= english.all * 0.95, english.told);
check('and nine in ten of the Hindi numbers at the least', own.right >= own.all * 0.9, own.told);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
