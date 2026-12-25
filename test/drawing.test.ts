import { describe, expect, it } from 'vitest';
import { grown, heightOf, leastHeight, NEW_HEIGHT, readable, strokesOf, type BoxStroke } from '../src/shared/ink/box';
import { packPoints } from '../src/shared/ink/points';

const good: BoxStroke = { tool: 'pen', size: 1, color: 'red', pts: packPoints([{ x: 100, y: 500, p: 0.5 }], 10) };
const damaged = [null, {}, { ...good, pts: '%%%' }, { ...good, pts: '' }, { ...good, size: 9 }, { ...good, tool: 'saw' }]; // prettier-ignore

describe('a drawing box', () => {
  it('passes over strokes that cannot be read, and measures by the others', () => {
    for (const s of damaged) expect(readable(s as BoxStroke), JSON.stringify(s)).toBe(false);
    expect(strokesOf([...damaged, good])).toEqual([good]);
    expect(strokesOf('nothing')).toEqual([]);
    expect(leastHeight([...damaged, good] as BoxStroke[])).toBe(leastHeight([good]));
    expect(grown(360, damaged[2] as BoxStroke)).toBe(360);
  });
  it('is never as high as nothing', () => {
    for (const h of [-5, 0, NaN, Infinity, null, undefined, 'x']) expect(heightOf(h)).toBe(NEW_HEIGHT);
    expect(heightOf(200)).toBe(200);
  });
  it('grows for a stroke near its lower edge only', () => {
    expect(grown(1000, good)).toBe(1000);
    expect(grown(520, good)).toBeGreaterThan(600);
  });
});
