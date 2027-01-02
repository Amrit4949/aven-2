/* What the tip over a web address says. */

import { expect, it } from 'vitest';
import { opens, webTip } from '../src/shared/text/webTip';

it('says where a web address goes, and that another kind cannot be opened', () => {
  expect(webTip('https://example.org/page/')).toBe('Open example.org/page in the browser');
  expect(webTip('HTTP://example.org/page?q=1')).toBe('Open example.org/page?q=1 in the browser');
  expect(webTip('mailto:someone@example.org?subject=x')).toBe('Write a mail to someone@example.org');
  for (const bad of ['', 'ftp://example.org/x', 'javascript:alert(1)', 'file:///C:/x', ' https://example.org']) {
    expect(opens(bad)).toBe(false);
    expect(webTip(bad)).toBe('This address cannot be opened');
  }
});

it('shortens a long address in the middle, and cuts no sign of Hindi in two', () => {
  const long = webTip(`https://example.org/${'संविधान/'.repeat(30)}last`);
  expect(long).toMatch(/^Open example\.org\/संविधान\/.*….*\/last in the browser$/);
  const signs = new Intl.Segmenter();
  expect(Array.from(signs.segment(long)).length).toBeLessThan(80);
  const [head, tail] = long.split('…');
  expect(`https://example.org/${'संविधान/'.repeat(30)}last`).toContain(head!.slice('Open '.length));
  expect(tail).not.toMatch(/^\p{M}/u);
});
