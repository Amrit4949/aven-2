/* A colour written in pasted HTML, as the nearest one a note has. Letter colours are not kept; a coloured
   ground is, as a highlight or the colour of a cell. */

type Rgb = [number, number, number];

const NAMED: Record<string, string> = {
  yellow: '#ffff00',
  lime: '#00ff00',
  aqua: '#00ffff',
  cyan: '#00ffff',
  fuchsia: '#ff00ff',
  magenta: '#ff00ff',
  red: '#ff0000',
  blue: '#0000ff',
  green: '#008000',
  orange: '#ffa500',
  gold: '#ffd700',
  pink: '#ffc0cb',
  khaki: '#f0e68c',
  salmon: '#fa8072',
  violet: '#ee82ee',
  purple: '#800080',
  lightyellow: '#ffffe0',
  lightgreen: '#90ee90',
  lightblue: '#add8e6',
  silver: '#c0c0c0',
  lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3',
  darkgray: '#a9a9a9',
  gray: '#808080',
  grey: '#808080',
  white: '#ffffff',
  black: '#000000',
};

function rgbOf(value: string): Rgb | null {
  // "yellow none repeat scroll" and the like: the first word that is a colour.
  const v = value.trim().toLowerCase();
  const fn = /^(rgba?|hsla?)\(([^)]*)\)/.exec(v);
  if (fn) {
    const parts = (fn[2] as string).split(/[\s,/]+/).filter(Boolean);
    if (parts.length === 4 && parseFloat(parts[3] as string) === 0) return null;
    if ((fn[1] as string).startsWith('rgb')) {
      const [r, g, b] = parts.slice(0, 3).map((p) => (p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p)));
      return [r ?? NaN, g ?? NaN, b ?? NaN].some(Number.isNaN) ? null : [r as number, g as number, b as number];
    }
    return fromHsl(parseFloat(parts[0] ?? ''), parseFloat(parts[1] ?? '') / 100, parseFloat(parts[2] ?? '') / 100);
  }
  for (const word of v.split(/\s+/)) {
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(NAMED[word] ?? word)?.[1];
    if (!hex) continue;
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb;
  }
  return null;
}

function fromHsl(h: number, s: number, l: number): Rgb | null {
  if ([h, s, l].some(Number.isNaN)) return null;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

function hsl([r, g, b]: Rgb): { h: number; s: number; l: number } {
  const [x, y, z] = [r / 255, g / 255, b / 255] as Rgb;
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h * 60, s, l };
}

/** A pale ground with less colour than this is the paper of the page it came from, which a browser writes on every run
    of words it copies. Paper is cream or sepia: a pale green, blue or pink is a highlight, as some apps draw them. */
const PAPER_CHROMA = 0.12;
const PAPER_HUES = { from: 20, to: 75 };

/** The highlight for a coloured ground, or null for white, black, greys, paper and nothing. */
export function highlightOf(value: string | undefined): 'yellow' | 'green' | 'blue' | 'pink' | 'orange' | null {
  const rgb = value ? rgbOf(value) : null;
  if (!rgb) return null;
  const { h, s, l } = hsl(rgb);
  if (s < 0.3 || l < 0.25 || l > 0.965) return null;
  const warm = h >= PAPER_HUES.from && h <= PAPER_HUES.to;
  if (warm && l > 0.88 && (Math.max(...rgb) - Math.min(...rgb)) / 255 < PAPER_CHROMA) return null;
  if (h < 18 || h >= 275) return 'pink';
  if (h < 40) return 'orange';
  if (h < 68) return 'yellow';
  if (h < 170) return 'green';
  return 'blue';
}

/** The colour of a table cell, or null for white, black and nothing. */
export function fillOf(value: string | undefined): string | null {
  const rgb = value ? rgbOf(value) : null;
  if (!rgb) return null;
  const { h, s, l } = hsl(rgb);
  if (l > 0.965 || l < 0.2) return null;
  if (s < 0.25) return 'grey';
  if (h < 18 || h >= 330) return 'red';
  if (h < 42) return 'orange';
  if (h < 68) return 'yellow';
  if (h < 170) return 'green';
  if (h < 260) return 'blue';
  return 'purple';
}
