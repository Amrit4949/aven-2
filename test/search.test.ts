/* Why a note was found, what the search does with Hindi, and the searches that are kept. Every word is made up. */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Library, type NoteHead } from '../src/main/library/library';
import { migrate, MIGRATIONS } from '../src/main/library/schema';
import type { NoteDoc } from '../src/shared/doc/types';
import { around, CLOSE, excerpt, finder, markAll, OPEN, pieces, wholeWords } from '../src/shared/search/found';
import { narrowed, parseQuery } from '../src/shared/search/parse';

const doc = (...lines: string[]): NoteDoc => ({
  type: 'doc',
  content: lines.map((t) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] })),
});
let dir: string;
let lib: Library;
let t = Date.parse('2026-12-22T09:00:00');
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'find-'));
  lib = new Library(dir, { now: () => t });
});
afterEach(() => {
  lib.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

/** A marked string with the signs written as ⟨ ⟩. */
const seen = (marked: string | null | undefined) =>
  marked?.replaceAll(OPEN, '⟨').replaceAll(CLOSE, '⟩') ?? marked ?? null;
const only = (query: string): NoteHead => {
  const { notes } = lib.list({ query });
  expect(notes).toHaveLength(1);
  return notes[0]!;
};
const why = (query: string) => {
  const { found } = only(query);
  return found && { title: seen(found.title), text: seen(found.text), in: found.in };
};
const titles = (query: string) => lib.list({ query }).notes.map((n) => n.title);
/** A picture with these words read in it, in a note of its own. */
function slide(title: string, words: string, ...lines: string[]): void {
  const file = lib.addFile(Uint8Array.from(Buffer.from(words)), { kind: 'picture', mime: 'image/png', words });
  lib.createNote({
    title,
    doc: {
      type: 'doc',
      content: [
        ...doc(...lines).content,
        { type: 'paragraph', content: [{ type: 'picture', attrs: { id: file.id } }] },
      ],
    },
  });
}
const filler = 'The committee met again and put off its report once more. '.repeat(60);

describe('why a note was found', () => {
  it('a word in the title is marked there', () => {
    lib.createNote({ title: 'Federalism in India', doc: doc('Powers are divided.') });
    expect(why('federal')).toEqual({ title: '⟨Federalism⟩ in India', text: null, in: 'words' });
  });

  it('a word in the middle of a long note comes with the words round it', () => {
    lib.createNote({ title: 'Committees', doc: doc(filler, 'The Sarkaria commission looked at the states.', filler) });
    const found = why('sarkaria')!;
    expect(found.in).toBe('words');
    expect(found.text).toContain('⟨Sarkaria⟩ commission');
    expect(found.text!.startsWith('…')).toBe(true);
    expect(found.text!.length).toBeLessThan(160);
    // Near the front of what is shown, so that two lines of a narrow list still hold it.
    expect(found.text!.indexOf('⟨')).toBeLessThan(45);
  });

  it('a word far down, and one across the end of what is read first, are found', () => {
    for (const [title, at] of [
      ['far', 40_000],
      ['edge', 2_990],
      ['near', 2_700],
    ] as const) {
      const words = `${'ab '.repeat(at / 3)}ombudsman${title} ${'cd '.repeat(3000)}`;
      lib.createNote({ title, doc: doc(words) });
      expect(why(`ombudsman${title}`)!.text).toContain(`⟨ombudsman${title}⟩`);
    }
  });

  it('Hindi is marked a whole word at a time', () => {
    lib.createNote({ title: 'भाग', doc: doc('भारत का संविधान सर्वोच्च विधि है और क्षेत्र बड़ा है।') });
    expect(why('संवि')!.text).toContain('⟨संविधान⟩');
    expect(why('क्षे')!.text).toContain('⟨क्षेत्र⟩');
    // Inside a word, by Aven's own cut.
    expect(why('विधान')!.text).toContain('⟨संविधान⟩');
    expect(why('र्वोच्')!.text).toContain('⟨सर्वोच्च⟩');
  });

  it('a letter with a nukta is found whether it came as one sign or as two', () => {
    const one = '\u095b';
    const two = '\u091c\u093c';
    lib.createNote({ title: 'pasted', doc: doc(`यह ${one}रूरी है और हर${one}ाना भी`) });
    lib.createNote({ title: `typed ${two}मीन`, doc: doc(`${two}मीन का कर`) });
    for (const z of [one, two]) {
      expect(titles(`${z}रूरी`)).toEqual(['pasted']);
      expect(titles(`${z}मीन`)).toEqual([`typed ${two}मीन`]);
      // Inside a word too.
      expect(titles(`र${z}ाना`)).toEqual(['pasted']);
      expect(why(`${z}रूरी`)!.text).toContain(`⟨${two}रूरी⟩`);
    }
  });

  it('a joined letter written with a joiner is not marked or cut in half', () => {
    const joinedWord = 'क्\u200dषेत्र';
    lib.createNote({ title: 'ZWJ', doc: doc(`${'पहले के शब्द '.repeat(12)}${joinedWord} बाद के शब्द`) });
    const found = why('षेत्र')!;
    expect(found.text).toContain(`⟨${joinedWord}⟩`);
  });

  it('a word read in a picture says so', () => {
    slide('A slide', 'Basic structure doctrine\nमूल ढाँचा', 'Notes of the class.');
    expect(why('doctrine')).toEqual({ title: null, text: expect.stringContaining('⟨doctrine⟩'), in: 'picture' });
    expect(why('ढाँचा')!.in).toBe('picture');
    // Inside a word of a picture.
    expect(why('octrin')!.text).toContain('⟨doctrine⟩');
  });

  it('the words of the note come before those of a picture or a tag', () => {
    slide('by picture', 'tribunal', 'nothing else here');
    lib.createNote({ title: 'by tag', doc: doc('nothing'), tags: ['tribunal'] });
    lib.createNote({ title: 'by words', doc: doc(`${filler} tribunal ${filler}`) });
    lib.createNote({ title: 'Tribunal', doc: doc('nothing') });
    expect(titles('tribunal')).toEqual(['Tribunal', 'by words', expect.any(String), expect.any(String)]);
  });

  it('a title comes first, also before a note that says the word ten times', () => {
    lib.createNote({ title: 'Other', doc: doc('federalism '.repeat(10)) });
    lib.createNote({ title: 'Federalism', doc: doc('nothing here at all. '.repeat(30)) });
    expect(titles('federalism')).toEqual(['Federalism', 'Other']);
    // Inside words the same order holds, though the other note was changed later.
    t += 60_000;
    lib.createNote({ title: 'Later', doc: doc('cooperative federalism') });
    expect(titles('ederalis')[0]).toBe('Federalism');
  });

  it('a tag says which tag', () => {
    lib.createNote({ title: 'Courts', doc: doc('nothing'), tags: ['polity/judiciary', 'mains'] });
    expect(why('judiciary')).toEqual({ title: null, text: '#polity/⟨judiciary⟩', in: 'tags' });
  });

  it('a quote sign in the typed words does no harm', () => {
    lib.createNote({ title: 'Quote', doc: doc('The "basic structure" of it, and a 5" line.') });
    for (const typed of ['"basic structure', 'basic"', '"', '5"', 'a"b']) expect(() => lib.list({ query: typed })).not.toThrow(); // prettier-ignore
    expect(why('"basic structure"')!.text).toContain('⟨basic structure⟩');
  });

  it('a note that holds the two marking signs itself cannot break the marks', () => {
    lib.createNote({
      title: `Odd ${OPEN}title`,
      doc: doc(`${CLOSE}<b>bold</b> ${OPEN} before the ombudsman ${CLOSE} after`),
      tags: [`t${OPEN}g`],
    });
    const { found } = only('ombudsman');
    expect(pieces(found!.text!).filter((p) => p.mark).map((p) => p.text)).toEqual(['ombudsman']); // prettier-ignore
    expect(found!.text).toContain('<b>bold</b>');
    expect(found!.title).toBeNull();
  });

  it('a letter the index takes for a plain one is still marked', () => {
    lib.createNote({ title: 'Accent', doc: doc('a résumé of the debate') });
    expect(why('resume')!.text).toContain('⟨résumé⟩');
  });

  it('no found part where nothing was typed to be found', () => {
    lib.createNote({ title: 'A', doc: doc('one'), tags: ['x'] });
    expect(only('#x').found).toBeUndefined();
    expect(lib.list().notes[0]!.found).toBeUndefined();
  });
});

it('a list of more notes than one question can name is still read whole', () => {
  lib.tx(() => {
    for (let i = 0; i < 33_000; i += 1)
      lib.db
        .prepare("INSERT INTO notes (id, notebookId, doc, createdAt, updatedAt) VALUES (?, 'inbox', ?, ?, ?)")
        .run(`n${i}`, '{"type":"doc","content":[]}', i, i);
  });
  expect(lib.list({}, 'updated', 100_000).notes).toHaveLength(33_000);
}, 60_000);

describe('special words the search does not know', () => {
  beforeEach(() => {
    lib.createNote({ title: 'Polity', doc: doc('money bill'), tags: ['polity'] });
    lib.createNote({ title: 'Ethics', doc: doc('GS 4 paper on ethics') });
  });

  it('are named, and looked for as written', () => {
    expect(parseQuery('tag:polity kind:clip is:favourite -type:x updated:soon').unknown).toEqual([
      'kind:clip',
      'is:favourite',
      'type:x',
      'updated:soon',
    ]);
    expect(parseQuery('https://example.org "a: b" has:table tag: in:').unknown).toEqual([]);
    expect(lib.list({ query: 'gs:4' })).toMatchObject({ total: 1, unknown: ['gs:4'], leftOut: false });
  });

  it('do not leave an old search finding nothing', () => {
    const old = lib.list({ query: 'tag:polity kind:clip' });
    expect(old).toMatchObject({ total: 1, unknown: ['kind:clip'], leftOut: true });
    expect(old.notes[0]!.title).toBe('Polity');
    expect(lib.listIds({ query: 'tag:polity kind:clip' })).toEqual([old.notes[0]!.id]);
  });

  it('alone, bring nothing and not every note', () => {
    expect(lib.list({ query: 'kind:clip' })).toMatchObject({ total: 0, unknown: ['kind:clip'], leftOut: false });
  });

  it('a special word still being typed finds nothing by itself', () => {
    expect(lib.list({ query: 'has:' }).total).toBe(2);
    expect(lib.list({ query: 'ethics in:' }).total).toBe(1);
  });
});

it('names of tags and notebooks are compared in NFC', () => {
  lib.saveNotebook({ id: 'z', name: '\u095brूरी Notes' });
  lib.createNote({ title: 'A', notebookId: 'z', doc: doc('x'), tags: ['\u095b'] });
  expect(titles('in:\u091c\u093crू')).toEqual(['A']);
  expect(titles('#\u091c\u093c')).toEqual(['A']);
});

it('a search narrowed by more words keeps them apart from a quote that was left open', () => {
  expect(parseQuery(narrowed('"money bill', 'tax'))).toMatchObject({ phrases: ['money bill'], words: ['tax'] });
  expect(parseQuery(narrowed('in:"Old notes', 'tax'))).toMatchObject({ notebooks: ['old notes'], words: ['tax'] });
  expect(narrowed('"money bill" x', 'tax')).toBe('"money bill" x tax');
});

describe('saved searches', () => {
  it('are kept, renamed, put in order, removed with a mark and brought back', () => {
    const a = lib.saveSearch({ query: 'tag:polity' });
    const b = lib.saveSearch({ name: 'Money bills', query: '"money bill"' });
    expect(a).toMatchObject({ name: 'tag:polity', query: 'tag:polity' });
    expect(lib.saveSearch({ query: ' tag:polity ' }).id).toBe(a.id);
    lib.saveSearch({ ...a, name: 'Polity' });
    lib.order('searches', [b.id, a.id]);
    expect(lib.searches().map((s) => s.name)).toEqual(['Money bills', 'Polity']);
    lib.removeSearch(b.id);
    expect(lib.searches().map((s) => s.name)).toEqual(['Polity']);
    expect(lib.db.prepare('SELECT count(*) AS n FROM searches').get()).toMatchObject({ n: 2 });
    lib.saveSearch(b);
    expect(lib.searches().map((s) => s.name)).toEqual(['Money bills', 'Polity']);
    expect(() => lib.saveSearch({ query: '  ' })).toThrow();
    expect(lib.db.prepare("SELECT 1 FROM outbox WHERE kind = 'places'").get()).toBeDefined();
  });

  it('mending takes a search over as the damaged file has it, and no comment comes of it', () => {
    const s = lib.saveSearch({ query: 'budget' });
    lib.adoptRow('searches', { ...s, name: 'Union budget', position: 1, deletedAt: 5 });
    lib.adoptRow('searches', { id: 'only-there', name: 'Monsoon', query: 'monsoon', position: 2, deletedAt: null });
    expect(lib.searches().map((x) => x.name)).toEqual(['Monsoon']);
    expect(lib.db.prepare('SELECT name, deletedAt FROM searches WHERE id = ?').get(s.id)).toMatchObject({
      name: 'Union budget',
      deletedAt: 5,
    });
    expect(lib.db.prepare('SELECT count(*) AS n FROM comments').get()).toMatchObject({ n: 0 });
  });

  it('the old ones keep their words, and a removed one stays removed when the old notes come again', () => {
    lib.bringSearches(['tag:polity updated:week', '"money bill"']);
    const [first] = lib.searches();
    expect(first).toMatchObject({ name: 'tag:polity updated:week', query: 'tag:polity updated:week' });
    lib.removeSearch(first!.id);
    lib.bringSearches(['tag:polity updated:week', '"money bill"']);
    expect(lib.searches().map((s) => s.query)).toEqual(['"money bill"']);
  });
});

it('searching, and keeping searches, changes no note, time, revision or version', () => {
  const n = lib.createNote({ title: 'A', doc: doc('the finance commission'), tags: ['x'] });
  slide('B', 'a slide about the commission', 'words');
  const all = () =>
    JSON.stringify([
      lib.db.prepare('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id').all(),
      lib.db.prepare('SELECT noteId, at FROM versions').all(),
    ]);
  const before = all();
  t += 3_600_000;
  for (const query of ['commission', 'ommiss', 'kind:x commission', '#x']) lib.list({ query });
  lib.listIds({ query: 'commission' });
  const s = lib.saveSearch({ query: 'commission' });
  lib.removeSearch(s.id);
  expect(all()).toBe(before);
  expect(lib.readNote(n.id).rev).toBe(n.rev);
});

it('a library of the version before loses the two signs from its search index, and nothing else', () => {
  const file = path.join(dir, 'old.db');
  const db = new DatabaseSync(file);
  migrate(db, undefined, 2);
  db.exec(`INSERT INTO find (noteId, title, body, extra) VALUES ('1', 'a' || char(2), 'b' || char(3) || 'c', ''),
      ('2', 'plain', 'words', 'tag');
    INSERT INTO searches (id, name, query, position) VALUES ('s', 'n', 'q', 1);`);
  let copied = 0;
  migrate(db, (from) => (copied = from));
  expect(copied).toBe(2);
  expect(db.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: MIGRATIONS.length });
  expect(db.prepare('SELECT title, body, extra FROM find ORDER BY noteId').all()).toEqual([
    { title: 'a ', body: 'b c', extra: '' },
    { title: 'plain', body: 'words', extra: 'tag' },
  ]);
  expect(db.prepare('SELECT * FROM searches').all()).toEqual([
    { id: 's', name: 'n', query: 'q', position: 1, deletedAt: null },
  ]);
  db.close();
});

describe('the cut and the marks by themselves', () => {
  it('cuts only between whole letters, also with no space anywhere', () => {
    const letter = 'क्षे';
    const long = letter.repeat(80);
    const cut = around(`${long}${OPEN}zz${CLOSE}${long}`);
    // Every letter at both ends is whole: the cut text is the word's mark, whole letters, and the two dots.
    expect(cut.replaceAll(OPEN, '').replaceAll(CLOSE, '')).toMatch(new RegExp(`^(${letter})*zz(${letter})*$|^…`, 'u'));
    const spaced = around(`${'ab '.repeat(40)}${OPEN}word${CLOSE}${' cd'.repeat(60)}`);
    expect(seen(spaced)).toMatch(/^…(ab )+⟨word⟩( cd)+…$/);
  });
  it('widens a mark to the word, and joins marks that meet', () => {
    expect(seen(wholeWords(`con${OPEN}stit${CLOSE}ution, ${OPEN}one${CLOSE}two`))).toBe('⟨constitution⟩, ⟨onetwo⟩');
    const inside = finder(['stit', 'ution'], [], true)!;
    expect(seen(markAll('Constitution constitutional', inside))).toBe('⟨Constitution⟩ ⟨constitutional⟩');
    expect(markAll('nothing', inside)).toBeNull();
  });
  it('finds as the index does: at the beginning of a word, a phrase whole, whatever stands between', () => {
    const at = (words: string[], phrases: string[], text: string) => seen(markAll(text, finder(words, phrases)!));
    expect(at(['con'], [], 'Second Consul, iCon')).toBe('Second ⟨Consul⟩, iCon');
    expect(at([], ['money bill'], 'The money, bill; a moneybill; money billed')).toBe(
      'The ⟨money, bill⟩; a moneybill; money billed',
    );
    expect(at(['gs:4'], [], 'GS 4 and GS-4')).toBe('⟨GS 4⟩ and ⟨GS-4⟩');
    expect(at(['(a+b)*'], [], 'x (a+b)* y')).toBe('x (⟨a+b⟩)* y');
    expect(at(['संवि'], [], 'भारत का संविधान')).toBe('भारत का ⟨संविधान⟩');
    expect(finder(['&'], [])).toBeNull();
    expect(seen(excerpt(`${'x '.repeat(5000)}needle ${'y '.repeat(5000)}`, finder(['needle'], [])!))).toMatch(
      /^…(x )+⟨needle⟩( y)+…$/,
    );
  });
});
