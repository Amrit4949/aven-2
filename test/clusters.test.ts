import { describe, expect, it } from 'vitest';
import { byHand, firstSign, joined, lastSign } from '../src/shared/text/clusters';

describe('letters the browser takes for one', () => {
  it('knows where a halant or a sign ties two of them together', () => {
    for (const [before, after] of [
      ['राज्', 'संविधान'],
      ['क', 'ि'],
      ['र', 'ं'],
      ['क्', 'षा'],
    ])
      expect(joined(before!, after!), `${before}|${after}`).toBe(true);
    for (const [before, after] of [
      ['राज्य', 'संविधान'],
      ['', 'संविधान'],
      ['राज्', ''],
      ['राज्', ' सभा'],
      ['राज्', 'abc'],
      ['a', 'b'],
      ['👩\u200d', '👧'],
    ])
      // prettier-ignore
      expect(joined(before!, after!), `${before}|${after}`).toBe(false);
  });
  it('leaves every other key to the browser', () => {
    expect(byHand('the ', 'state', { text: 'x' })).toBeNull();
    expect(byHand('हम ', 'संविधान', { text: 'र' })).toBeNull();
    expect(byHand('राज्य', '', { back: true, word: false })).toBeNull();
    expect(byHand('', '', { back: false, word: true })).toBeNull();
  });
  it('takes a key that ends or begins between the two, and says how much it rubs out', () => {
    expect(byHand('राज', 'संविधान', { text: '्' })).toEqual({ back: 0, ahead: 0 });
    expect(byHand('राज्', 'संविधान', { text: 'य' })).toEqual({ back: 0, ahead: 0 });
    // The last sign only, as everywhere.
    expect(byHand('राज्य', 'संविधान', { back: true, word: false })).toEqual({ back: 1, ahead: 0 });
    expect(byHand('हम राज्', 'संविधान', { back: true, word: true })).toEqual({ back: 4, ahead: 0 });
    expect(byHand('राज्', 'संविधान है', { back: false, word: false })).toEqual({ back: 0, ahead: 2 });
    expect(byHand('राज्', 'संविधान है', { back: false, word: true })).toEqual({ back: 0, ahead: 7 });
    expect(byHand('क्😀', 'स', { back: true, word: false })).toEqual({ back: 2, ahead: 0 });
  });
  it('is quick on a line of 100,000 signs', () => {
    const long = 'राज्'.repeat(25_000);
    const began = performance.now();
    for (let i = 0; i < 100; i += 1) byHand(i % 3 ? long : `${long},`, long, { back: true, word: i % 2 === 0 });
    expect(performance.now() - began).toBeLessThan(1000);
  });
  it('measures one sign', () => {
    expect([firstSign('संविधान'), firstSign(''), lastSign('राज्'), lastSign('')]).toEqual([2, 0, 1, 0]);
  });
});
