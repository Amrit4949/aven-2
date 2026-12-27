import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { RealDisk } from '../src/main/drive/disk';
import { exportEverything } from '../src/main/export/everything';
import { Exporting, type ExportNeeds } from '../src/main/export/export';
import { exportMarkdown, type MarkdownJob } from '../src/main/export/markdown';
import { writeNew } from '../src/main/export/newFile';
import { Library } from '../src/main/library/library';
import type { DocNode } from '../src/shared/doc/types';
import { all, bring, full, whole } from './fixtures/backKit';
import { doc, filesIn, para } from './fixtures/copyKit';
import { pngOf } from './fixtures/pictures';
import { all as parts, shown, tree } from './fixtures/readMarkdown';

let dir: string;
let lib: Library;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aven-export-'));
  lib = new Library(path.join(dir, 'Library'));
});
afterEach(() => {
  lib.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const folder = (name: string) => {
  const to = path.join(dir, name);
  mkdirSync(to, { recursive: true });
  return to;
};
const job = (to: string, what: MarkdownJob['what']): MarkdownJob => ({
  library: lib,
  folder: to,
  what,
  stopped: () => false,
  tell: () => undefined,
});
const letters = (text: string) => (text.normalize('NFC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('');
const holds = (got: string, want: string) => {
  let k = 0;
  for (const c of got) if (c === want[k]) k += 1;
  return k >= want.length;
};
const notes = () => lib.listIds({}).map((id) => lib.readNote(id));
const words = (id: string) => (lib.db.prepare('SELECT text FROM notes WHERE id = ?').get(id) as { text: string }).text;
/** The places in a Markdown file that point at a file beside it. */
const pointed = (md: string): string[] => {
  const t = tree(md);
  return [...parts(t, 'link'), ...parts(t, 'image')]
    .map((p) => p.url ?? '')
    .filter((u) => u && !/^(https?|mailto|data):/.test(u))
    .map((u) => decodeURIComponent(u));
};

describe('Markdown', () => {
  test('every note goes out with every word, and every link to a file finds it', async () => {
    full(lib);
    const to = folder('out');
    const done = await exportMarkdown(job(to, { all: true }));
    expect(done.name).toMatch(/^Notes from Aven \d{4}-\d\d-\d\d$/);
    expect(done.notes).toBe(notes().length);
    expect(done.missing).toBe(0);
    const files = [...filesIn(to).keys()];
    const md = files.filter((f) => f.endsWith('.md'));
    expect(md.length).toBe(notes().length);
    const texts = md.map((f) => letters(shown(tree(readFileSync(path.join(to, f), 'utf8')))));
    for (const n of notes()) {
      const want = letters(`${n.title}${words(n.id)}`);
      expect(
        texts.some((t) => holds(t, want)),
        `a file with every word of ${n.title || n.firstLine}`,
      ).toBe(true);
    }
    for (const f of md)
      for (const link of pointed(readFileSync(path.join(to, f), 'utf8')))
        expect(existsSync(path.join(to, path.dirname(f), link)), `${f} points at ${link}`).toBe(true);
  });

  test('a note goes out with its picture, recording and drawing beside it, and never over a file', async () => {
    const picture = lib.addFile(pngOf(20, 10, 1), { kind: 'picture', mime: 'image/png', name: 'Map.png' }).id;
    const sound = lib.addFile(Uint8Array.of(1, 2, 3), {
      kind: 'recording',
      mime: 'audio/webm',
      name: 'Recording, 22 Dec',
    }).id;
    const paper = lib.addFile(Uint8Array.of(4, 5), { kind: 'document', mime: 'application/pdf', name: 'Plan.pdf' }).id;
    const program = lib.addFile(Uint8Array.of(6), {
      kind: 'document',
      mime: 'application/octet-stream',
      name: 'Tool.exe',
    }).id;
    const chip = (type: string, id: string, name: string): DocNode => ({ type, attrs: { id, name } });
    const note = lib.createNote({
      title: 'Polity: the Union',
      doc: doc(
        para('', { type: 'picture', attrs: { id: picture, caption: 'The map' } }),
        para(
          '',
          chip('recording', sound, 'Recording, 22 Dec'),
          chip('attachment', paper, 'Plan.pdf'),
          chip('attachment', program, 'Tool.exe'),
        ),
        { type: 'drawing', attrs: { height: 200, paper: 'blank', ink: [] } },
        para('राज्य के नीति निदेशक तत्व'),
      ),
    });
    const to = folder('out');
    writeFileSync(path.join(to, 'Polity the Union.md'), 'mine');
    mkdirSync(path.join(to, 'Polity the Union (2) files'));
    writeFileSync(path.join(to, 'Polity the Union (2) files', 'keep.txt'), 'also mine');
    const before = filesIn(to);

    const first = await exportMarkdown(job(to, { note: note.id }));
    const second = await exportMarkdown(job(to, { note: note.id }));
    expect([first.name, second.name]).toEqual(['Polity the Union (2).md', 'Polity the Union (3).md']);
    const after = filesIn(to);
    for (const [file, hash] of before) expect(after.get(file)).toBe(hash);

    const md = readFileSync(path.join(to, first.name), 'utf8');
    const links = pointed(md);
    expect(links.length).toBe(5);
    for (const link of links) expect(existsSync(path.join(to, link)), link).toBe(true);
    expect(links.filter((l) => l.startsWith('Polity the Union (2) files (2)/')).length).toBe(5);
    expect(links.map((l) => path.basename(l)).sort()).toEqual(
      ['Map.png', 'Plan.pdf', 'Polity the Union (2) drawing 1.svg', 'Recording, 22 Dec.webm', 'Tool.bin'].sort(),
    );
    expect(md).toContain('राज्य के नीति निदेशक तत्व');
  });

  test('a notebook goes into a new folder of its own, and links between its notes work', async () => {
    const book = lib.saveNotebook({ name: 'Polity' }).id;
    const a = lib.createNote({ title: 'Union', notebookId: book, doc: doc('first') });
    lib.createNote({
      title: 'States',
      notebookId: book,
      doc: doc(para('see ', { type: 'noteLink', attrs: { id: a.id, title: 'Union' } })),
    });
    lib.createNote({ title: 'Elsewhere', doc: doc('not in it') });
    const to = folder('out');
    mkdirSync(path.join(to, 'Polity'));
    const done = await exportMarkdown(job(to, { notebook: book }));
    expect(done).toEqual({ name: 'Polity (2)', notes: 2, missing: 0 });
    expect([...filesIn(to).keys()].sort()).toEqual(['Polity (2)/States.md', 'Polity (2)/Union.md']);
    expect(pointed(readFileSync(path.join(to, 'Polity (2)', 'States.md'), 'utf8'))).toEqual(['Union.md']);
  });

  test('until all of it is written its name says so, and half a file never has a real name', async () => {
    const book = lib.saveNotebook({ name: 'Polity' }).id;
    for (const title of ['A', 'B', 'C']) lib.createNote({ title, notebookId: book, doc: doc(title) });
    const to = folder('out');
    let seen = 0;
    const stopped = exportMarkdown({
      ...job(to, { notebook: book }),
      stopped: () => (seen += 1) > 2,
      tell: () => expect(readdirSync(to)).toEqual(['Polity (not finished)']),
    });
    await expect(stopped).rejects.toMatchObject({ wrote: 'Polity (not finished)' });
    expect(readdirSync(path.join(to, 'Polity (not finished)')).sort()).toEqual(['A.md', 'B.md']);
    // The next one is a new folder, and what is left of the first stays.
    expect((await exportMarkdown(job(to, { notebook: book }))).name).toBe('Polity');
    expect(readdirSync(to).sort()).toEqual(['Polity', 'Polity (not finished)']);

    // The power goes while a file is written: what lies there does not look like a file of notes.
    const at = folder('one');
    let there: string[] = [];
    const bytes = {
      *[Symbol.iterator]() {
        yield Buffer.from('the first half');
        there = readdirSync(at);
        throw new Error('the power went');
      },
    };
    await expect(writeNew(at, 'Title', '.pdf', bytes as unknown as string)).rejects.toThrow('the power went');
    expect(there).toEqual(['Title.pdf.part-aven']);
    expect(readdirSync(at)).toEqual([]);
    writeFileSync(path.join(at, 'Title.pdf'), 'mine');
    writeFileSync(path.join(at, 'Title.pdf.part-aven'), 'left of an earlier one');
    expect(await writeNew(at, 'Title', '.pdf', 'whole')).toBe('Title (2).pdf');
    expect(
      readdirSync(at)
        .map((n) => [n, readFileSync(path.join(at, n), 'utf8')])
        .sort(),
    ).toEqual([
      ['Title (2).pdf', 'whole'],
      ['Title.pdf', 'mine'],
      ['Title.pdf.part-aven', 'left of an earlier one'],
    ]);
  });

  test('a picture whose file is gone is counted, and the note goes all the same', async () => {
    const picture = lib.addFile(pngOf(4, 4, 2), { kind: 'picture', mime: 'image/png' }).id;
    const note = lib.createNote({
      title: 'One',
      doc: doc(para('words ', { type: 'picture', attrs: { id: picture } })),
    });
    rmSync(lib.fileOf(picture)!.path);
    const done = await exportMarkdown(job(folder('out'), { note: note.id }));
    expect(done.missing).toBe(1);
    expect(readFileSync(path.join(dir, 'out', 'One.md'), 'utf8')).toContain('words');
  });
});

describe('Everything', () => {
  const everything = (to: string, more: { stopped?: () => boolean } = {}) =>
    exportEverything({
      library: lib,
      folder: to,
      work: path.join(dir, 'work'),
      computer: 'made-up',
      stopped: more.stopped ?? (() => false),
      tell: () => undefined,
      failed: (e) => {
        throw e;
      },
    });

  test('comes back whole with "Bring back", and changes nothing in the library', async () => {
    full(lib);
    // An old record and an older text: only the copy of the whole library holds these.
    lib.db.prepare("INSERT INTO legacy (kind, oldId, record, broughtAt) VALUES ('meta', 'made-up', '{}', 1)").run(); // prettier-ignore
    const before = all(lib);
    expect((before.versions as unknown[]).length).toBeGreaterThan(0);
    const to = folder('out');
    const done = await everything(to);
    expect(done.name).toMatch(/^Everything from Aven \d{4}-\d\d-\d\d$/);
    expect(done.missing).toBe(0);
    expect(all(lib)).toEqual(before);
    // Nothing of the snapshot stays, and no word of the run was written into the library.
    expect(existsSync(path.join(dir, 'work'))).toBe(false);
    expect(lib.setting('libraryId')).toBeUndefined();
    expect(lib.copied('own', 'about')).toBeNull();

    const other = new Library(path.join(dir, 'Other'));
    try {
      const kit = { dir: path.join(dir, 'kit'), lib: other, now: () => Date.now() } as never;
      const report = await bring(kit, path.join(to, done.name), { disk: new RealDisk() });
      expect(report.look).toEqual([]);
      expect(report.notes.damaged + report.files.missing + report.files.damaged + report.notes.unread).toBe(0);
      // The library had never had an id, as the Drive copy was never on: the export gave it one of its own.
      const rows = all(other);
      rows.settings = (rows.settings as { key: string }[]).filter((r) => r.key !== 'libraryId');
      expect(rows).toEqual(before);
      expect(whole(other)).toBe(true);
    } finally {
      other.close();
    }
  });

  test('never writes over an earlier one, and a stopped one says so in its name', async () => {
    full(lib);
    const to = folder('out');
    const one = await everything(to);
    const kept = filesIn(path.join(to, one.name));
    const two = await everything(to);
    expect(two.name).toBe(`${one.name} (2)`);
    expect(filesIn(path.join(to, one.name))).toEqual(kept);

    let steps = 0;
    await expect(everything(to, { stopped: () => (steps += 1) > 8 })).rejects.toThrow('Stopped');
    const left = readdirSync(to).find((n) => n.endsWith('(not finished)'));
    expect(left).toBeDefined();
    expect(existsSync(path.join(dir, 'work'))).toBe(false);
  });
});

describe('where nothing is written', () => {
  const door = (chosen: string): Exporting => {
    const needs: ExportNeeds = {
      library: () => lib,
      ask: () => Promise.resolve(chosen),
      tell: () => undefined,
      keepOut: () => ({ own: [path.join(dir, 'Aven 2')], data: [] }),
      disk: new RealDisk(),
      work: path.join(dir, 'work'),
      computer: 'made-up',
      failed: () => undefined,
    };
    return new Exporting(needs);
  };

  test('the old Aven, a Drive copy and Aven itself', async () => {
    lib.createNote({ title: 'One', doc: doc('words') });
    const old = folder('My Drive/Aven Notes');
    const copy = folder('My Drive/Aven Library/Polity');
    const own = folder('Aven 2/Look');
    for (const [chosen, why] of [
      [old, 'old'],
      [copy, 'inside'],
      [own, 'own'],
    ] as const) {
      const before = filesIn(chosen);
      expect(await door(chosen).markdown({ all: true })).toEqual({ how: 'refused', why });
      expect(await door(chosen).everything()).toEqual({ how: 'refused', why });
      expect(filesIn(chosen)).toEqual(before);
      expect(readdirSync(chosen)).toEqual([]);
    }
  });
});

/* Found on the owner's notes, in a clipped web page: a picture that was never got from the web is written as a link of
   its own, and it stood inside a link, followed at once by another. A link in a link is not Markdown: the outer one
   broke, and its address stood between the two halves of a word. */
describe('a link in a link', () => {
  const [A, B, SRC] = ['https://a.example.org/x', 'https://b.example.org/y', 'https://c.example.org/p.png'];
  const linked = (text: string, href: string): DocNode => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }); // prettier-ignore
  const web = (href: string): DocNode => ({
    type: 'picture',
    attrs: { id: null, src: SRC, caption: 'The old map' },
    marks: [{ type: 'link', attrs: { href } }],
  });
  const markdownOf = async (...content: DocNode[]) => {
    const note = lib.createNote({ title: 'Clipped', doc: { type: 'doc', content } });
    const to = folder(`out-${note.id}`);
    const done = await exportMarkdown(job(to, { note: note.id }));
    const md = readFileSync(path.join(to, done.name), 'utf8');
    const t = tree(md);
    return { md, words: letters(shown(t)), links: parts(t, 'link').map((p) => p.url), note };
  };
  const inCell = (...content: DocNode[]): DocNode => ({
    type: 'table',
    content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 2 }, content: [{ type: 'paragraph', content }] }] }], // prettier-ignore
  });

  for (const [where, wrap] of [
    ['in a line', (c: DocNode[]): DocNode => ({ type: 'paragraph', content: c })],
    ['in a merged cell', (c: DocNode[]): DocNode => inCell(...c)],
  ] as const)
    test(`a picture still on the web inside a link loses no word and no address, ${where}`, async () => {
      const content = [
        { type: 'text', text: 'Plain words ' },
        web(A),
        linked(' then linked wo', A),
        linked('rds after', B),
      ];
      const got = await markdownOf(wrap(content));
      expect(holds(got.words, letters('Plain words The old map then linked words after')), got.md).toBe(true);
      // The word that two links share is one word still.
      expect(got.words).toContain('words');
      // No address stands among the words, and no link in a link.
      expect(got.words).not.toContain('exampleorg');
      if (where === 'in a line') expect(got.links).toEqual([SRC, A, B]);
      else for (const address of [SRC, A, B]) expect(got.md).toContain(`href="${address}"`);
      expect(got.md).not.toMatch(/<a [^>]*>(?:(?!<\/a>).)*<a /);
    });

  test('a link round nothing but such a picture keeps its address', async () => {
    const got = await markdownOf({ type: 'paragraph', content: [web(A)] });
    expect(got.links).toEqual([SRC, A]);
    expect(got.words).toContain(letters('The old map (link)'));
    expect(got.words).not.toContain('exampleorg');
  });

  test('a file and a note named inside a link stay links of their own', async () => {
    const paper = lib.addFile(Uint8Array.of(4, 5), { kind: 'document', mime: 'application/pdf', name: 'Plan.pdf' }).id;
    const chip: DocNode = { type: 'attachment', attrs: { id: paper, name: 'Plan.pdf' }, marks: [{ type: 'link', attrs: { href: A } }] }; // prettier-ignore
    const got = await markdownOf({ type: 'paragraph', content: [linked('see ', A), chip, linked(' there', A)] });
    expect(got.links).toEqual([A, 'Clipped files/Plan.pdf', A]);
  });
});
