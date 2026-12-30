/* "Copy facts for help" goes to strangers: numbers, versions and kinds only. A made-up library and folder are filled
   with every kind of private thing, each marked "zq", and none of them may come out. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { facts, type FactsNeeds } from '../src/main/about/facts';
import { Troubles, troublesIn } from '../src/main/about/troubles';
import { Library } from '../src/main/library/library';

const root = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'facts-'));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const PRIVATE = {
  title: 'Zqtitle of a note',
  words: 'Zqwords about the Preamble and zqsanvidhan',
  hindi: 'गोपनीय शब्द',
  tag: 'zqtag/zqinner',
  notebook: 'Zqnotebook',
  space: 'Zqspace',
  task: 'Zqtask to do',
  search: 'tag:zqsearch',
  comment: 'Zqcomment',
  file: 'Zqfile.pdf',
  user: 'Zquser',
  folder: 'C:\\Users\\Zquser\\Zqdrive\\My Drive\\Aven Library',
  web: 'https://zqsite.example.org/zqpage',
  mail: 'zqsomeone@example.org',
  online: 'https://zqlaptop.tail-zq123.ts.net/mcp',
  secret: 'zqsecret-made-up-0123456789',
  client: 'zqclient-made-up-9876543210',
  token: 'zqtoken-made-up-abcdef',
  trouble: 'ENOENT: no such file, open C:\\Users\\Zquser\\zqletter.txt',
  app: 'Zqapp Assistant',
  model: 'zqmodel-1',
};

const empty = (dir: string) => new Library(path.join(dir, 'Library'));
const base = (library: Library): FactsNeeds => ({
  name: 'Aven 2',
  library,
  version: '1.0.0',
  made: { electron: '45.8.2', chrome: '150.0.1', node: '24.1.0' },
  system: { name: 'Windows', version: '10.0.26100', arch: 'x64' },
  screens: [{ width: 1366, height: 768, scale: 1.25 }],
  free: 59_000_000_000,
  drive: null,
  copies: { count: 0, newest: null },
  troubles: [],
});

/** A folder of the app with every private thing in it, as the app would leave it. */
function filled() {
  const dir = path.join(root, 'full');
  const library = empty(dir);
  const space = library.saveSpace({ name: PRIVATE.space });
  const book = library.saveNotebook({ name: PRIVATE.notebook, spaceId: space.id });
  const note = library.createNote({
    title: PRIVATE.title,
    notebookId: book.id,
    tags: [PRIVATE.tag],
    kind: 'clip',
    source: PRIVATE.web,
    doc: {
      type: 'doc',
      content: [PRIVATE.words, PRIVATE.hindi, PRIVATE.mail, PRIVATE.online, PRIVATE.secret].map((text) => ({
        type: 'paragraph',
        content: [{ type: 'text', text }],
      })),
    },
  });
  library.addTask(PRIVATE.task, '2026-12-30', note.id);
  library.saveSearch({ name: PRIVATE.search, query: PRIVATE.search });
  library.saveComment(note.id, { text: PRIVATE.comment, quote: PRIVATE.title });
  library.addFile(new TextEncoder().encode('%PDF-1.4 made up'), {
    kind: 'document',
    name: PRIVATE.file,
    mime: 'application/pdf',
  });
  library.saveSetting('drive', { on: true, folder: PRIVATE.folder, inDrive: true });
  library.saveSetting('ai', { on: true, model: PRIVATE.model, language: 'en', read: true });
  library.saveSetting('broughtIn', { notes: { added: 12, renewed: 1, beside: 0 }, look: [{ noteId: note.id }] });
  writeFileSync(path.join(dir, 'ai-apps.json'), JSON.stringify({ apps: [{ name: PRIVATE.app }], on: true }));
  writeFileSync(path.join(dir, 'ai-online.json'), JSON.stringify({ address: PRIVATE.online, id: PRIVATE.client, token: PRIVATE.token })); // prettier-ignore
  writeFileSync(path.join(dir, 'ai-secret'), PRIVATE.secret);
  writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ gemini: PRIVATE.secret }));
  writeFileSync(path.join(dir, 'troubles.json'), JSON.stringify([{ at: 1_700_000_000_000, why: 'locked', words: PRIVATE.trouble }, { at: 1, why: PRIVATE.trouble }])); // prettier-ignore
  return { dir, library };
}

/** The words of a text, without numbers and dates. */
const wordsOf = (text: string) => new Set(text.match(/\p{L}+/gu) ?? []);

describe('the facts for help', () => {
  const { dir, library } = filled();
  const troubles = new Troubles(path.join(dir, 'troubles.json')).list();
  const text = facts({
    ...base(library),
    drive: { doing: 'copied', notes: 1, toGo: 0 },
    copies: { count: 3, newest: '2026-12-29' },
    troubles,
  });
  afterAll(() => library.close());

  it('hold the numbers that help', () => {
    expect(text).toContain('Aven 2, version 1.0.0');
    expect(text).toContain('Windows 10.0.26100, x64');
    expect(text).toContain('Screen 1: 1366 x 768 at 125%');
    expect(text).toMatch(/Library: shape \d+, [\d.]+ MB/);
    expect(text).toContain('Notes: 1, in the trash: 0');
    expect(text).toContain('Drive copy: on, copied, notes in it: 1, waiting: 0');
    expect(text).toContain('AI helper: on');
    expect(text).toContain('From the old Aven: 13 notes brought in');
    expect(text).toContain('Safety copies: 3, newest: 2026-12-29');
    expect(text).toContain('2023-11-14 22:13 locked');
  });

  it('hold none of the private things', () => {
    const lower = text.toLowerCase();
    expect(lower).not.toContain('zq');
    for (const value of Object.values(PRIVATE)) expect(lower).not.toContain(value.toLowerCase());
    for (const sign of ['@', '://', 'ts.net', '\\', '.pdf', 'गोपनीय']) expect(text).not.toContain(sign);
  });

  it('are made of the same words for a full library as for an empty one', () => {
    const bare = empty(path.join(root, 'bare'));
    const fixed = wordsOf(facts({ ...base(bare), troubles: [{ at: 0, why: 'locked' }] }));
    bare.close();
    // What stands only where there is something to tell.
    for (const word of ['notes', 'brought', 'in', 'on', 'copied', 'notes', 'it', 'waiting']) fixed.add(word);
    expect([...wordsOf(text)].filter((w) => !fixed.has(w))).toEqual([]);
  });

  it('hold no number of the owner’s: names that look like numbers, versions, days or paths', () => {
    // Each is unlike any number the facts may tell, so that finding it means that it came from the name.
    const names = ['73.91.82', '918273645', '4711-08-15', 'D:\\8642 13579', '192.168.77.41', '+91 70707 31313'];
    const odd = empty(path.join(root, 'numbers'));
    for (const name of names) {
      const book = odd.saveNotebook({ name });
      const note = odd.createNote({ title: name, notebookId: book.id, tags: [name] });
      odd.addTask(name, null, note.id);
      odd.saveSearch({ name, query: name });
      odd.saveSpace({ name });
    }
    odd.saveSetting('drive', { on: true, folder: `C:\\Users\\${names[1]}\\My Drive`, inDrive: true });
    odd.saveSetting('broughtIn', { notes: { added: names[1], renewed: { n: names[1] }, beside: null }, stopped: names[0] }); // prettier-ignore
    const told = facts({ ...base(odd), drive: { doing: names[1]!, notes: 0, toGo: 0 }, troubles: [{ at: 0, why: 'other' }] }); // prettier-ignore
    odd.close();
    for (const name of names) {
      expect(told).not.toContain(name);
      for (const part of name.match(/\d{3,}/g) ?? []) expect(told).not.toContain(part);
    }
  });

  it('do not know this computer or who sits at it', () => {
    const { username, homedir } = userInfo();
    // Alone, each could be a word or a number of the facts by chance ("root", "7").
    for (const own of [hostname(), homedir, username].filter((w) => w.length > 5)) expect(text).not.toContain(own);
    const source = ['about', 'facts', 'troubles'].map((f) => readFileSync(`src/main/about/${f}.ts`, 'utf8')).join('\n');
    expect(source).not.toMatch(/node:os|hostname|userInfo|homedir|process\.env/);
  });

  it('tell nothing strange that a setting or a number holds', () => {
    const odd = facts({
      ...base(library),
      name: PRIVATE.user,
      version: `1.0.0 ${PRIVATE.user}`,
      system: { name: PRIVATE.user, version: PRIVATE.folder, arch: PRIVATE.user },
      drive: { doing: PRIVATE.folder, notes: Number.NaN, toGo: 0 },
      copies: { count: 1, newest: PRIVATE.folder },
    });
    expect(odd.toLowerCase()).not.toContain('zq');
    expect(odd).toContain('version unknown');
  });
});

describe('the troubles that are kept', () => {
  it('are a kind and a time, and no more, and at most twenty', () => {
    const file = path.join(root, 'troubles.json');
    let at = 0;
    const troubles = new Troubles(file, () => (at += 1000));
    for (let i = 0; i < 30; i += 1) troubles.add('full');
    expect(troubles.list()).toHaveLength(20);
    expect(troubles.list().at(-1)).toEqual({ at: 30_000, why: 'full' });
  });
  it('a file that is not as it should be gives nothing strange', () => {
    expect(troublesIn('not a list')).toEqual([]);
    expect(troublesIn('{"at":1}')).toEqual([]);
    expect(troublesIn(JSON.stringify([{ at: 'x', why: 'full' }, { at: 1, why: 'other', words: 'Zq' }, { at: 1e300, why: 'full' }]))).toEqual([{ at: 1, why: 'other' }]); // prettier-ignore
  });
  it('a folder that cannot be written to does not stop anything', () => {
    const troubles = new Troubles(path.join(root, 'no', 'such', 'folder.json'));
    expect(() => troubles.add('full')).not.toThrow();
  });
});
