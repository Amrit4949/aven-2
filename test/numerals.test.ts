/* Hindi numbers read a second time, in Hindi alone. What the reader gave is written here by hand, as it was seen to
   give it on made-up slides. */

import { expect, it } from 'vitest';
import { askAgain, withNumerals, type ReadLine } from '../src/shared/ocr/numerals';

/** A line of words, each as wide as ten times its place says; "word:sure" where the reader was less sure than 95. */
const line = (text: string, y = 0): ReadLine => ({
  words: text.split(' ').map((w, i) => {
    const [word = '', sure = '95'] = w.split(':');
    return { text: word, confidence: Number(sure), bbox: { x0: i * 100, x1: i * 100 + 60, y0: y, y1: y + 30 } };
  }),
});
const both = (first: string, second: string) => withNumerals([line(first)], [line(second)]);

it('a Hindi number taken for English letters, figures or a sign is put right', () => {
  expect(both('oly:84 अनुच्छेद पर', '०७:73 अनुच्छेद पर')).toBe('०७ अनुच्छेद पर');
  expect(both('+:33 ol:67 अनुच्छेद', '०:41 ०७:77 अनुच्छेद')).toBe('+ ०७ अनुच्छेद');
  expect(both('अनुच्छेद 43 में', 'अनुच्छेद ५३ में')).toBe('अनुच्छेद ५३ में');
  expect(both('भाग 3, और', 'भाग ३, और')).toBe('भाग ३, और');
  expect(both('भाग © और', 'भाग ७ और')).toBe('भाग ७ और');
  expect(both('कृषि wo:83', 'कृषि ७०:96')).toBe('कृषि ७०');
  // By itself in its line, as in a table.
  expect(withNumerals([line('सभा'), line('oy', 50)], [line('सभा'), line('०४', 50)])).toBe('सभा\n०४');
});

it('English numbers and words stay, in lines of Hindi too', () => {
  expect(both('अनुच्छेद 370 में', 'अनुच्छेद 370 में')).toBe('अनुच्छेद 370 में');
  // A part of a number, or letters, is no Hindi number.
  expect(both('सन 1950 में', 'सन १950 में')).toBe('सन 1950 में');
  expect(both('भारत vs:80 चीन', 'भारत ४५:96 चीन')).toBe('भारत vs चीन');
  expect(both('कृषि go:80 G20', 'कृषि ६०:96 ६२०')).toBe('कृषि go G20');
  expect(both('भाग 3 और', 'भाग ३:59 और')).toBe('भाग 3 और');
  expect(both('भाग OC और', 'भाग ०८ और')).toBe('भाग OC और');
  // Nothing in a line of English is doubted, whatever the second reading makes of it.
  expect(both('go to Part 3', '६० ४० (आ ३')).toBe('go to Part 3');
  // Hindi words, and numbers read as Hindi the first time, are as they were.
  expect(both('भाग ३१८ सभा', 'भाग ३४१८ ५५')).toBe('भाग ३१८ सभा');
});

it('a bullet stays a sign, also one that hangs on a number', () => {
  expect(both('« संविधान', '० संविधान')).toBe('« संविधान');
  const second = line('० ५३ सभा');
  Object.assign(second.words[0]!.bbox, { x0: 0, x1: 15 });
  Object.assign(second.words[1]!.bbox, { x0: 20, x1: 60 });
  expect(withNumerals([line('«43 _ सभा')], [second])).toBe('«५३ _ सभा');
});

it('a picture is read again only if it has Hindi and something to doubt on it', () => {
  expect(askAgain([line('Article 21'), line('Right to life')])).toBe(false);
  expect(askAgain([line('संविधान का भाग ३')])).toBe(false);
  expect(askAgain([line('संविधान का भाग 3')])).toBe(true);
  expect(askAgain([])).toBe(false);
});
