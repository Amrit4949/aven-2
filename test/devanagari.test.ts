/* Where letter spacing must pass over a line. */

import { expect, it } from 'vitest';
import { devanagariRuns, onlyDevanagari } from '../src/shared/text/devanagari';

const runs = (text: string) => devanagariRuns(text).map((r) => text.slice(r.from, r.to));

it('finds the Hindi of a line, with the spaces and stops that follow it', () => {
  expect(runs('plain words')).toEqual([]);
  expect(runs('भारत का संविधान')).toEqual(['भारत का संविधान']);
  expect(runs('The word भारत का, India, and राज्य।')).toEqual(['भारत का, ', 'राज्य।']);
  expect(runs('अनुच्छेद 370 है')).toEqual(['अनुच्छेद ', 'है']);
  expect(runs('क\u200dष (क) India')).toEqual(['क\u200dष (क) ']);
});

it('knows a line of Hindi alone', () => {
  expect(onlyDevanagari('भारत का संविधान, भाग ५।')).toBe(true);
  expect(onlyDevanagari('अनुच्छेद 370')).toBe(true);
  expect(onlyDevanagari('भारत (India)')).toBe(false);
  expect(onlyDevanagari('370')).toBe(false);
  expect(onlyDevanagari('')).toBe(false);
});
