/* Files coming in: the parts that need no browser. What a page of HTML becomes is in `filesIn.mjs`, with the real
   reading page. All of it is made up. */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Base64, readEnex } from '../src/main/import/enexFile';
import { liesIn, named, walk, type Found } from '../src/main/import/walk';
import type { DocNode } from '../src/shared/doc/types';
import { enexDate, EnexReader, type EnexEvent } from '../src/shared/import/enex';
import { readMarkdown } from '../src/shared/import/markdown';
import { readText } from '../src/shared/import/plainText';
import { decodeText } from '../src/shared/import/text';
import { XmlStream } from '../src/shared/import/xml';
import type { El } from '../src/shared/paste/tree';

const noHtml = (): El => ({ tag: 'body', attrs: {}, kids: [] });
const words = (nodes: DocNode[]): string => nodes.map((n) => n.text ?? words(n.content ?? [])).join('|');

describe('bytes as words', () => {
  test('UTF-8, UTF-16 with its mark, and an older Windows', () => {
    expect(decodeText(Buffer.from('café हिन्दी 🦦')).text).toBe('café हिन्दी 🦦');
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('मंगूस', 'utf16le')]);
    expect(decodeText(le).text).toBe('मंगूस');
    const be = Buffer.from(le).swap16();
    expect(decodeText(be).text).toBe('मंगूस');
    expect(decodeText(Uint8Array.of(0x93, 0x6f, 0x6b, 0x94, 0x20, 0x63, 0x61, 0x66, 0xe9)).text).toBe('“ok” café');
  });
  test('a few broken bytes do not spoil the Hindi round them', () => {
    const bytes = Buffer.concat([Buffer.from('संविधान की प्रस्तावना'), Buffer.from([0xff]), Buffer.from(' भाग')]);
    expect(decodeText(bytes).text).toContain('संविधान की प्रस्तावना');
    expect(decodeText(bytes).text).toContain('भाग');
  });
  test('what is no text is told', () => {
    expect(decodeText(Uint8Array.of(1, 0, 2, 0, 0)).binary).toBe(true);
    expect(decodeText(Buffer.from('plain', 'utf16le')).binary).toBe(true);
  });
  test('a web page is believed about its letters', () => {
    const page = Buffer.concat([Buffer.from('<meta charset="windows-1252"><p>caf'), Buffer.from([0xe9])]);
    expect(decodeText(page, true).text).toContain('café');
  });
});

const PNG = Buffer.from('made-up bytes of a picture');
const EXPORT = `<?xml version="1.0"?><!DOCTYPE en-export SYSTEM "about:blank"><en-export>
<note><title>A &amp; B</title><content><![CDATA[<en-note><div>x ]] > y</div></en-note>]]></content>
<created>20261222T093000Z</created><tag>one</tag><tag>two &lt;3</tag>
<resource><data encoding="base64">${PNG.toString('base64')}</data><mime>image/png</mime>
<resource-attributes><file-name>a.png</file-name></resource-attributes></resource></note>
<note><title>Second</title><content>&lt;en-note&gt;z&lt;/en-note&gt;</content></note></en-export>`;

function read(text: string, size: number): EnexEvent[] {
  const reader = new EnexReader();
  const out: EnexEvent[] = [];
  for (let i = 0; i < text.length; i += size) out.push(...reader.push(text.slice(i, i + size)));
  return [...out, ...reader.end()];
}
const notes = (events: EnexEvent[]) => events.flatMap((e) => (e.type === 'note' ? [e.note] : []));
const data = (events: EnexEvent[]) => events.map((e) => (e.type === 'data' ? e.text : '')).join('');

describe('exported notes', () => {
  test('read the same however the file is cut into pieces', () => {
    for (const size of [1, 2, 3, 7, 100, 100_000]) {
      const events = read(EXPORT, size);
      const [a, b] = notes(events);
      expect(a).toMatchObject({ title: 'A & B', tags: ['one', 'two <3'], cut: false });
      expect(a!.content.trim()).toBe('<en-note><div>x ]] > y</div></en-note>');
      expect(b!.content.trim()).toBe('<en-note>z</en-note>');
      expect(Buffer.from(data(events).trim(), 'base64')).toEqual(PNG);
      expect(events.find((e) => e.type === 'resource')).toMatchObject({ mime: 'image/png', name: 'a.png', cut: false });
    }
  });
  test('a file cut off gives what it had, and says that it was cut', () => {
    const cut = read(EXPORT.slice(0, EXPORT.indexOf('Second') + 30), 50);
    expect(notes(cut).map((n) => [n.title, n.cut])).toEqual([
      ['A & B', false],
      ['Second', true],
    ]);
    const inData = read(EXPORT.slice(0, EXPORT.indexOf('base64">') + 14), 9);
    expect(inData.find((e) => e.type === 'resource')).toMatchObject({ cut: true });
  });
  test('another kind of file holds no note', () => {
    const reader = new EnexReader();
    reader.push('<html><body>no notes <b>here</body>');
    reader.end();
    expect(reader.seen).toBe(false);
  });
  test('dates', () => {
    expect(new Date(enexDate('20261222T093000Z')!).toISOString()).toBe('2026-12-22T09:30:00.000Z');
    for (const bad of ['', 'yesterday', '20261399T000000Z', '20260230T000000Z', '2026-12-22'])
      expect(enexDate(bad)).toBeNull();
  });
  test('a "<" that is no tag is a sign', () => {
    let text = '';
    const xml = new XmlStream({ open: () => undefined, close: () => undefined, text: (t) => (text += t) });
    for (const piece of ['1 < 2 and <', ' 3 & 4 &am', 'p; 5']) xml.push(piece);
    xml.end();
    expect(text).toBe('1 < 2 and < 3 & 4 & 5');
  });
  test('a broken tag is words, and costs no time however many there are: it is read in the main process', () => {
    let text = '';
    const xml = new XmlStream({ open: () => undefined, close: () => undefined, text: (t) => (text += t) });
    const began = performance.now();
    for (const broken of ['<a "', '<a ', '<!DOCTYPE x [ ', "<b c='<"]) for (let i = 0; i < 20; i += 1) xml.push(broken.repeat(3000)); // prettier-ignore
    xml.end();
    // It took minutes. The machine of the checks may be ten times slower than the one this was written on.
    expect(performance.now() - began).toBeLessThan(2000);
    expect(text.length).toBeGreaterThan(800_000);
    expect(notes(read('<!DOCTYPE en-export [<!ENTITY a "x > y">]><en-export><note><title>T</title></note>', 5))[0]!.title).toBe('T'); // prettier-ignore
  });
  test('whatever letters the file is written in, and whatever it says of them', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aven-letters-'));
    const whole = (said: string) =>
      `<?xml version="1.0" encoding="${said}"?>\n<en-export><note><title>विधेयक 🦦</title><content>x</content></note></en-export>`;
    const le = Buffer.from(whole('UTF-16'), 'utf16le');
    try {
      for (const [name, bytes] of [
        ['UTF-8', Buffer.from(whole('UTF-8'))],
        ['UTF-8 with a mark', Buffer.from(`\ufeff${whole('UTF-8')}`)],
        ['UTF-8 that says UTF-16', Buffer.from(whole('UTF-16'))],
        ['UTF-16 without a mark', le],
        ['UTF-16 with its mark, the other way round', Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(le).swap16()])], // prettier-ignore
      ] as const) {
        const file = path.join(dir, 'x.enex');
        writeFileSync(file, bytes);
        const got: string[] = [];
        await readEnex(file, { part: null, stop: () => false, read: () => undefined }, (item) => {
          got.push(item.note.title);
          return Promise.resolve();
        });
        expect([name, got]).toEqual([name, ['विधेयक 🦦']]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test('base64 strictly, in pieces', () => {
    const bytes = Buffer.from('twenty-two bytes here!');
    const all = bytes.toString('base64');
    for (const size of [1, 3, 5, 64]) {
      const b = new Base64();
      const parts: Buffer[] = [];
      for (let i = 0; i < all.length; i += size) parts.push(b.add(`${all.slice(i, i + size)}\n`));
      parts.push(b.end());
      expect(Buffer.concat(parts)).toEqual(bytes);
      expect(b.bad).toBe(false);
    }
    for (const bad of ['!!!', 'ab=c', 'abcde', 'abcd===']) {
      const b = new Base64();
      b.add(bad);
      b.end();
      expect([bad, b.bad]).toEqual([bad, true]);
    }
  });
});

describe('a Markdown file', () => {
  test('facts at the top are read; a rule at the top with words under it is none', () => {
    const facts = readMarkdown('---\ntitle: T\ntags:\n  - a\n  - b\naliases: kept\n---\nBody.', 'f.md', noHtml);
    expect(facts.title).toBe('T');
    expect(facts.tags).toEqual(['a', 'b']);
    // A fact that is not known is not thrown away.
    expect(words(facts.blocks)).toContain('aliases: kept');
    const rule = readMarkdown('---\nThese words stand between two rules.\n---\nAnd these.', 'f.md', noHtml);
    expect(words(rule.blocks)).toContain('These words stand between two rules.');
    expect(words(rule.blocks)).toContain('And these.');
  });
  test('the head Aven writes over a note is its title, tags and days, and its headings come back as they were', () => {
    const got = readMarkdown(
      '# A \\* title\n\nNotebook: Polity  \nTags: x, y  \nWritten: 2 December 2026  \nChanged: 3 December 2026\n\n---\n\n## One\n\n#### Three\n\n```\n## not a heading\n```',
      'f.md',
      noHtml,
    );
    expect(got.title).toBe('A * title');
    expect(got.tags).toEqual(['x', 'y']);
    expect(new Date(got.createdAt!).getDate()).toBe(2);
    expect(got.blocks.map((b) => [b.type, b.attrs?.level])).toEqual([
      ['heading', 1],
      ['heading', 3],
      ['codeBlock', undefined],
    ]);
    expect(words(got.blocks)).toContain('## not a heading');
  });
  test('a few tags, signs written out, and addresses in "<…>"', () => {
    const got = readMarkdown(
      '<u>under</u> H<sub>2</sub>O &lt;b&gt; &amp; <https://example.org/a_b> `<u>code</u>` <x>kept</x>',
      'f.md',
      noHtml,
    );
    const [para] = got.blocks;
    const run = (text: string) => para!.content!.find((n) => n.text?.includes(text));
    expect(run('under')!.marks).toEqual([{ type: 'underline' }]);
    expect(run('2')!.marks).toEqual([{ type: 'subscript' }]);
    expect(words([para!])).toContain('<b> & ');
    expect(run('example.org')!.marks![0]!.type).toBe('link');
    expect(run('<u>code</u>')!.marks).toEqual([{ type: 'code' }]);
    expect(words([para!])).toContain('<x>kept</x>');
  });
  test('what lies beside it is asked for; an address of another kind stays as written', () => {
    const got = readMarkdown('![pic](<a b/c.png> "t") [doc](d.pdf) [no](javascript:x=1) ![w](https://e.org/w.png)', 'f.md', noHtml); // prettier-ignore
    expect(got.refs).toEqual([
      { target: 'a b/c.png', label: 'pic', image: true },
      { target: 'd.pdf', label: 'doc', image: false },
    ]);
    expect(words(got.blocks)).toContain('[no](javascript:x=1)');
  });
  test('a date that cannot be read is told', () => {
    expect(readMarkdown('---\ncreated: once\n---\nx', 'f.md', noHtml).troubles).toEqual(['date']);
  });
});

test('a file of the old Aven’s Drive folder: its head is read, and nothing of it stands in the note', () => {
  for (const name of readdirSync('test/fixtures/drive/notes')) {
    const got = readMarkdown(readFileSync(path.join('test/fixtures/drive/notes', name), 'utf8'), name, noHtml);
    expect(got.title).toBe(name.split('--')[0]);
    expect(got.blocks.map((b) => b.type)).not.toContain('codeBlock');
    expect(words(got.blocks)).not.toMatch(/aven: 1|bodyLength/);
    expect(got.createdAt).toBeGreaterThan(0);
  }
});

test('in a file of the old Aven, a tag is words, as it is when its whole folder is brought in', () => {
  const [para] = readMarkdown('---\naven: 1\ntitle: T\n---\n<b>as typed</b> &amp; so', 'f.md', noHtml).blocks;
  expect(words([para!])).toBe('<b>as typed</b> &amp; so');
});

test('a text file: a line each, whatever ends its lines', () => {
  const got = readText('One\r\nTwo\rThree\n\n\nFour\u2028Five', 'Made up.txt');
  expect(got.title).toBe('Made up');
  expect(words(got.blocks)).toBe('One|Two|Three||Four|Five');
});

describe('what a note may name', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'aven-walk-'));
  const at = (rel: string, text = 'x') => {
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  let note: Found;
  beforeAll(() => {
    at('secret.png');
    at('chosen/pic.png');
    at('chosen/sub/inner.png');
    at('chosen/sub/note.md');
    at('chosen/attachments/old.png');
    note = { path: path.join(dir, 'chosen', 'sub', 'note.md'), name: 'note.md', kind: 'markdown', folder: 'sub', root: path.join(dir, 'chosen'), beside: false }; // prettier-ignore
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test('only what lies under what was chosen', async () => {
    expect(await named(note, 'inner.png')).toBeTruthy();
    expect(await named(note, '../pic.png')).toBeTruthy();
    expect(await named(note, 'attachments/old.png')).toBeTruthy();
    for (const out of ['../../secret.png', `${dir}/secret.png`, '/etc/hostname', 'file:///etc/hostname', 'C:\\x.png'])
      expect([out, await named(note, out)]).toEqual([out, null]);
  });
  test.skipIf(process.platform === 'win32')('and a link that leads out is not followed', async () => {
    symlinkSync(path.join(dir, 'secret.png'), path.join(dir, 'chosen', 'sub', 'way.png'));
    expect(await named(note, 'way.png')).toBeNull();
    const walked = await walk([path.join(dir, 'chosen')]);
    expect(walked.files.map((f) => f.name)).not.toContain('way.png');
    expect(walked.problems).toContainEqual({ name: 'way.png', what: 'cannot-read' });
  });
  test.skipIf(process.platform === 'win32')('a folder reached by a link is read by its true name', async () => {
    symlinkSync(path.join(dir, 'chosen'), path.join(dir, 'way-in'));
    const walked = await walk([path.join(dir, 'way-in')]);
    const picture = walked.files.find((f) => f.name === 'inner.png')!;
    const note_ = walked.files.find((f) => f.name === 'note.md')!;
    expect(await named(note_, 'inner.png')).toBe(picture.path);
  });
  test('a folder "attachments" beside a folder "notes" only, and not one that is a link', async () => {
    at('old/notes/n.md');
    at('old/attachments/a.png');
    at('other/words/n.md');
    at('other/attachments/a.png');
    at('trick/notes/n.md');
    const kind = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(path.join(dir, 'other', 'attachments'), path.join(dir, 'trick', 'attachments'), kind);
    const from = (rel: string): Found => ({ path: path.join(dir, rel), name: 'n.md', kind: 'markdown', folder: null, root: path.dirname(path.join(dir, rel)), beside: false }); // prettier-ignore
    expect(await named(from('old/notes/n.md'), 'attachments/a.png')).toBeTruthy();
    expect(await named(from('other/words/n.md'), 'attachments/a.png')).toBeNull();
    expect(await named(from('trick/notes/n.md'), 'attachments/a.png')).toBeNull();
    expect(await named(from('old/notes/n.md'), 'attachments/../../other/attachments/a.png')).toBeNull();
  });
  test('a folder that is a link (on Windows a junction) is not gone into, and is named', async () => {
    at('far/secret.md');
    at('far/secret.png');
    at('near/note.md');
    const kind = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(path.join(dir, 'far'), path.join(dir, 'near', 'way'), kind);
    const walked = await walk([path.join(dir, 'near')]);
    expect(walked.files.map((f) => f.name)).toEqual(['note.md']);
    expect(walked.problems).toEqual([{ name: 'way', what: 'cannot-read' }]);
    expect(await named(walked.files[0]!, 'way/secret.png')).toBeNull();
  });
  test('whatever way an address outside is written, nothing there is named', async () => {
    const out = path.join(dir, 'secret.png');
    const slashed = out.replaceAll('\\', '/');
    for (const target of [
      out,
      slashed,
      encodeURI(slashed),
      `file:///${slashed}`,
      `file://${slashed}`,
      `FILE:${slashed}`,
      '..\\..\\secret.png',
      '%2e%2e/%2e%2e/secret.png',
      '..%2F..%2Fsecret.png',
      'inner.png/../../../secret.png',
      './/../../secret.png',
      `\\\\localhost\\${out.replace(':', '$')}`,
      `//localhost/${slashed.replace(':', '$')}`,
      `\\\\?\\${out}`,
      `\\\\.\\${out}`,
      `%5C%5Clocalhost%5C${out.replace(':', '$')}`,
      `C:secret.png`,
      '~/secret.png',
      '',
      '.',
      '..',
    ])
      expect([target, await named(note, target)]).toEqual([target, null]);
  });
  test('a whole disk may be the folder: a USB stick with notes at its top', () => {
    const win = path.win32;
    for (const [file, folder, is] of [
      ['E:\\pics\\a.png', 'E:\\', true],
      ['E:\\a.png', 'E:\\', true],
      ['e:\\Notes\\a.png', 'E:\\notes', true],
      ['E:\\notes', 'E:\\notes', false],
      ['E:\\notes2\\a.png', 'E:\\notes', false],
      ['F:\\a.png', 'E:\\', false],
      ['\\\\server\\share\\a.png', 'E:\\', false],
      ['\\\\server\\share\\a.png', '\\\\server\\share\\', true],
    ] as const)
      expect([file, folder, liesIn(file, folder, win)]).toEqual([file, folder, is]);
    expect(liesIn('/pics/a.png', '/', path.posix)).toBe(true);
    expect(liesIn('/pics/..a.png', '/pics', path.posix)).toBe(true);
  });
  test('what lies too deep is named, and looking can be stopped', async () => {
    at(`deep/${'d/'.repeat(14)}far down.md`);
    at('deep/top.md');
    const walked = await walk([path.join(dir, 'deep')]);
    expect(walked.files.map((f) => f.name)).toEqual(['top.md']);
    expect(walked.problems).toEqual([{ name: 'd', what: 'too-deep' }]);
    expect((await walk([path.join(dir, 'deep')], () => true)).files).toEqual([]);
  });
  test('the files beside a saved page are no notes of their own', async () => {
    at('saved/Page.html');
    at('saved/Page_files/a.png');
    at('saved/Page_files/b.js');
    const walked = await walk([path.join(dir, 'saved')]);
    expect(walked.files.map((f) => [f.name, f.beside]).sort()).toEqual([
      ['Page.html', false],
      ['a.png', true],
    ]);
    expect(walked.problems).toEqual([]);
    expect(walked.folders).toEqual([]);
  });
});
