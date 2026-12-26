/* The names of the files in the Drive copy: held against the rules of Windows, and written to a real disk, on
   GitHub's Windows too. Every name is made up. */

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanName, folderName, freeName, keepsName, nameKey, noteName, PART, roomIn } from '../src/main/drive/names';
import { dice } from './fixtures/randomNote';

const at = new Date(2026, 11, 22, 14).getTime();
const note = (title: string, firstLine = '') => noteName({ title, firstLine, createdAt: at });
const signs = (s: string) => [...new Intl.Segmenter().segment(s)].length;
/** What Windows says of a name, written here once more. */
const valid = (name: string) =>
  name.length > 0 &&
  name.length <= 255 &&
  name.isWellFormed() &&
  !/[<>:"/\\|?*\p{Cc}]/u.test(name) &&
  !/[. ]$/.test(name) &&
  !/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(\.|$)/i.test(name);

const HARD: [title: string, name: string][] = [
  ['Money Bill', 'Money Bill'],
  ['अनुच्छेद 110: धन विधेयक', 'अनुच्छेद 110 धन विधेयक'],
  ['What is "GDP"? <1/2> a\\b|c*', 'What is GDP 1 2 a b c'],
  ['CON', '_CON'],
  ['nul.txt', '_nul.txt'],
  ['Com1', '_Com1'],
  ['lpt9 ', '_lpt9'],
  ['COM¹', '_COM¹'],
  ['CONSTITUTION', 'CONSTITUTION'],
  ['a.', 'a'],
  ['a. . .', 'a'],
  [' .NET ', '.NET'],
  ['~$draft', '$draft'],
  ['desktop.ini', '_desktop.ini'],
  ['tab\tnew\nline\u0007', 'tab new line'],
  ['photo\u202egpj.exe', 'photogpj.exe'],
  ['half \ud83d', 'half'],
  ['e\u0301t\u00e9', 'été'],
  ['👨\u200d👩\u200d👧 family', '👨\u200d👩\u200d👧 family'],
];

describe('names', () => {
  it('what Windows does not take goes, the rest stays', () => {
    for (const [title, name] of HARD) expect(note(title)).toBe(name);
  });
  it('the title, else the first line, else the day', () => {
    expect(note(' ... ', 'Ask in the library?')).toBe('Ask in the library');
    expect(note('', '')).toBe('Untitled 22 Dec 2026');
    expect(note('???', '***')).toBe('Untitled 22 Dec 2026');
    expect(folderName(' ')).toBe('Untitled notebook');
  });
  it('200 letters are cut between whole letters, Hindi signs stay together', () => {
    expect(note('a'.repeat(200))).toBe('a'.repeat(80));
    expect(note(`${'a'.repeat(79)} b`)).toBe('a'.repeat(79));
    for (const sign of ['क्षि', 'र्मा', 'é', '👨\u200d👩\u200d👧', 'त्र']) {
      const name = note(sign.repeat(200));
      expect(name.length % sign.length).toBe(0);
      expect(name).toBe(sign.repeat(name.length / sign.length));
      expect(signs(name)).toBeLessThanOrEqual(80);
      expect(Buffer.byteLength(name)).toBeLessThan(230);
    }
    expect(note(`a${'\u0301'.repeat(3000)}`).length).toBeLessThanOrEqual(60);
  });
  it('two that look the same are one name', () => {
    const same = (a: string, b: string) => expect(nameKey(note(a))).toBe(nameKey(note(b)));
    same('Money Bill', 'MONEY bill');
    same('\u00e9tat', 'E\u0301TAT');
    same('क्\u200dषेत्र', 'क्षेत्र');
    same('क्\u200cषेत्र', 'क्षेत्र');
    same('a.', 'A');
    expect(nameKey('संविधान')).not.toBe(nameKey('सावधान'));
    // The joiner itself stays in the name, as it was written.
    expect(note('क्\u200dषेत्र')).toBe('क्\u200dषेत्र');
  });
  it('the second of a name gets a number, and keeps it', () => {
    const taken = new Set(['money bill', 'money bill (2)']);
    expect(freeName('Money Bill', (k) => taken.has(k))).toBe('Money Bill (3)');
    expect(freeName('Speaker', (k) => taken.has(k))).toBe('Speaker');
    expect(keepsName('Money Bill (2)', 'Money Bill')).toBe(true);
    expect(keepsName('Money Bill', 'Money Bill')).toBe(true);
    expect(keepsName('Money Bills', 'Money Bill')).toBe(false);
    expect(keepsName('money bill', 'Money Bill')).toBe(false);
  });
  it('the whole path stays under 240, being written and in the trash too', () => {
    for (const length of [3, 20, 60, 100, 135]) {
      const root = `G:\\${'x'.repeat(length - 3)}`;
      const room = roomIn(root)!;
      const folder = folderName('Indian Polity and Governance '.repeat(9), room.folder);
      const name = noteName({ title: 'Consider the following statements '.repeat(9), firstLine: '', createdAt: at }, room.note(folder)); // prettier-ignore
      expect(name.length).toBeGreaterThan(20);
      for (const inside of [folder, '_aven\\trash\\2026-12-26'])
        expect(`${root}\\${inside}\\${name} (999).md${PART}`.length).toBeLessThan(240);
    }
    expect(roomIn(`G:\\${'x'.repeat(180)}`)).toBeNull();
  });
  it('20,000 random titles all give a name that Windows takes', () => {
    const { rnd, pick } = dice(7);
    const piece = ['a', 'Z', '.', ' ', '..', 'CON', 'nul', ':', '?', '\\', '/', '\u200d', '\u200b', '\ufeff', 'क्', 'षि', 'ं', '👍🏽', '\ud800', '\udc00', '\u0000', '\t', '~$', '́', '(2)', '\u00a0', 'İ', 'ß']; // prettier-ignore
    for (let i = 0; i < 20_000; i += 1) {
      const title = Array.from({ length: rnd(9) }, () => pick(piece)).join('');
      const units = 21 + rnd(200);
      const name = noteName({ title, firstLine: '', createdAt: at }, units);
      if (!valid(name) || name !== name.normalize('NFC') || name.length > units + 1)
        expect.fail(`${JSON.stringify(title)} gave ${JSON.stringify(name)}`);
      expect(cleanName(name, 255)).toBe(name);
    }
  });
});

describe('on a real disk', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'names-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

  it('each can be written beside its place, moved there, listed and read', () => {
    for (const [i, [title]] of HARD.entries()) {
      mkdirSync(path.join(dir, String(i)));
      const folder = path.join(dir, String(i), folderName(title));
      const file = path.join(folder, `${note(title)}.md`);
      mkdirSync(folder);
      writeFileSync(file + PART, title.toWellFormed());
      renameSync(file + PART, file);
      expect(readdirSync(folder)).toEqual([`${note(title)}.md`]);
      expect(readFileSync(file, 'utf8')).toBe(title.toWellFormed());
    }
    HARD.forEach(([title], i) => expect(readdirSync(path.join(dir, String(i)))).toEqual([folderName(title)]));
  });

  it('the longest there can be, in English and in Hindi', () => {
    const root = path.join(dir, 'r'.repeat(Math.max(1, 134 - dir.length)));
    const room = roomIn(root)!;
    mkdirSync(root);
    for (const words of ['Consider the following statements ', 'राष्ट्रपति और मंत्रिपरिषद ']) {
      const folder = folderName(words.repeat(9), room.folder);
      const name = `${noteName({ title: words.repeat(9), firstLine: '', createdAt: at }, room.note(folder))} (999).md`;
      const file = path.join(root, folder, name);
      expect(file.length + PART.length).toBeLessThan(240);
      mkdirSync(path.join(root, folder));
      writeFileSync(file + PART, 'x');
      renameSync(file + PART, file);
      expect(readdirSync(path.join(root, folder))).toEqual([name]);
    }
  });
});
