import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Library } from '../src/main/library/library';
import { tooMany } from '../src/main/library/safety';
import type { NoteDoc } from '../src/shared/doc/types';
import { parseQuery } from '../src/shared/search/parse';

const doc = (...lines: string[]): NoteDoc => ({
  type: 'doc',
  content: lines.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })),
});
let dir: string;
let lib: Library;
let t = Date.parse('2026-12-22T09:00:00');
const tick = (ms: number) => {
  t += ms;
};
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'lib-'));
  lib = new Library(dir, { now: () => t });
});
afterEach(() => {
  try {
    lib.close();
  } catch {
    /* closed already */
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});
const ids = (query: string) => lib.list({ query }).notes.map((n) => n.title);

describe('saving', () => {
  it('saves, and refuses a change made on an older copy', () => {
    const n = lib.createNote({ title: 'Preamble', doc: doc('We, the people') });
    const a = lib.saveNote(n.id, { doc: doc('We, the people of India') }, n.rev);
    expect(a).toMatchObject({ ok: true, rev: 2 });
    expect(lib.saveNote(n.id, { doc: doc('an old window writes') }, n.rev)).toEqual({
      ok: false,
      reason: 'newer-copy',
      rev: 2,
    });
    expect(lib.readNote(n.id).doc).toEqual(doc('We, the people of India'));
  });
  it('a refused change makes a version of the newer text, which the window goes over next', () => {
    const n = lib.createNote({ doc: doc('one') });
    lib.saveNote(n.id, { doc: doc('two') }, 1); // a version of "one" is kept, so none is due for ten minutes
    lib.saveNote(n.id, { doc: doc('newer, from another place') }, 2);
    expect(lib.saveNote(n.id, { doc: doc('mine') }, 2)).toMatchObject({ ok: false, rev: 3 });
    expect(lib.saveNote(n.id, { doc: doc('mine, and more') }, 3)).toMatchObject({ ok: true });
    const texts = lib.versions(n.id).map((v) => lib.readVersion(n.id, v.at));
    expect(texts).toContainEqual(doc('newer, from another place'));
  });
  it('keeps older texts, and going back can itself be undone', () => {
    const n = lib.createNote({ doc: doc('first') });
    let rev = n.rev;
    const save = (text: string) => {
      const r = lib.saveNote(n.id, { doc: doc(text) }, rev);
      if (r.ok) rev = r.rev;
    };
    tick(1000);
    save('second');
    tick(1000);
    save('third');
    tick(11 * 60_000);
    save('fourth');
    expect(lib.versions(n.id).map((v) => lib.readVersion(n.id, v.at).content[0]?.content?.[0]?.text)).toEqual([
      'third',
      'first',
    ]);
    lib.restoreVersion(n.id, lib.versions(n.id)[1]!.at);
    expect(lib.readNote(n.id).doc).toEqual(doc('first'));
    expect(lib.versions(n.id).map((v) => lib.readVersion(n.id, v.at).content[0]?.content?.[0]?.text)).toContain(
      'fourth',
    );
  });
  it('going back brings the title back with the text', () => {
    const n = lib.createNote({ title: 'First name', doc: doc('first') });
    tick(1000);
    lib.saveNote(n.id, { title: 'Second name', doc: doc('second') }, n.rev);
    lib.restoreVersion(n.id, lib.versions(n.id)[0]!.at);
    expect(lib.readNote(n.id)).toMatchObject({ title: 'First name', doc: doc('first') });
    expect(lib.versions(n.id)[0]).toMatchObject({ title: 'Second name', why: 'before going back' });
  });
  it('keeps the text before a big cut, whatever the clock says', () => {
    const long = 'word '.repeat(200);
    const n = lib.createNote({ doc: doc('x') });
    tick(1000);
    const a = lib.saveNote(n.id, { doc: doc(long) }, n.rev);
    tick(1000);
    lib.saveNote(n.id, { doc: doc('oops') }, a.rev);
    expect(
      lib
        .versions(n.id)
        .some(
          (v) => v.why === 'before a big cut' && lib.readVersion(n.id, v.at).content[0]?.content?.[0]?.text === long,
        ),
    ).toBe(true);
  });
  it('a save that fails half-way changes nothing', () => {
    const n = lib.createNote({ title: 'A', doc: doc('one') });
    expect(() =>
      lib.tx(() => {
        lib.saveNote(n.id, { doc: doc('two') }, n.rev);
        throw new Error('stop');
      }),
    ).toThrow('stop');
    expect(lib.readNote(n.id).doc).toEqual(doc('one'));
    expect(ids('two')).toEqual([]);
  });
  it('trash and back', () => {
    const n = lib.createNote({ title: 'A', doc: doc('one') });
    lib.trash([n.id]);
    expect(lib.list().total).toBe(0);
    expect(lib.list({ trashed: true }).total).toBe(1);
    lib.restore([n.id]);
    expect(lib.list().total).toBe(1);
  });
});

describe('search', () => {
  beforeEach(() => {
    lib.db
      .prepare("INSERT INTO notebooks (id, name, position, createdAt, updatedAt) VALUES ('p', 'POLITY MMP+', 1, 1, 1)")
      .run();
    lib.createNote({ title: 'संविधान', doc: doc('भारत का संविधान सर्वोच्च है'), tags: ['polity/constitution'] });
    lib.createNote({ title: 'सावधान', doc: doc('सावधान रहें') });
    lib.createNote({
      title: 'Preamble',
      notebookId: 'p',
      doc: doc('The Constitution derives its authority from the people'),
      tags: ['polity'],
    });
    lib.createNote({
      title: 'Nephrons',
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'kidney', marks: [{ type: 'highlight', attrs: { color: 'green' } }] },
              { type: 'text', text: ' unit, 100% sure' },
            ],
          },
        ],
      },
    });
  });
  it('finds Hindi words exactly, and by their beginning', () => {
    expect(ids('संविधान')).toEqual(['संविधान']);
    expect(ids('संवि')).toEqual(['संविधान']);
    expect(ids('सावधान')).toEqual(['सावधान']);
  });
  it('finds words, phrases, beginnings, and parts of words', () => {
    expect(ids('constit')).toEqual(['Preamble', 'संविधान']);
    /* the second by its tag */ expect(ids('"authority from"')).toEqual(['Preamble']);
    expect(ids('stitution')).toEqual(['Preamble']);
    expect(ids('"from authority"')).toEqual([]);
  });
  it('leaves words out', () => {
    expect(ids('constitution -people')).toEqual(['संविधान']);
  });
  it('finds by tag (with the tags inside it), notebook and highlight', () => {
    expect(ids('tag:polity').sort()).toEqual(['Preamble', 'संविधान']);
    expect(ids('#polity/constitution')).toEqual(['संविधान']);
    expect(ids('in:polity')).toEqual(['Preamble']);
    expect(ids('in:"polity mmp+" people')).toEqual(['Preamble']);
    expect(ids('hl:green')).toEqual(['Nephrons']);
  });
  it('a title counts more than the text', () => {
    lib.createNote({ title: 'People', doc: doc('nothing') });
    expect(ids('people')[0]).toBe('People');
  });
  it('never throws, whatever is typed', () => {
    for (const s of [
      '"',
      '""',
      '*',
      'AND',
      'NOT (',
      'tag:',
      'in:"',
      '-',
      '--',
      'a" OR "b',
      "'; DROP TABLE notes; --",
      '%',
      '100%',
      'updated:nonsense',
      'updated:2026-99',
      '(((',
      'NEAR/2',
      '\u0000',
      ':',
      'है',
      '😀',
      '-😀',
      'x'.repeat(5000),
    ])
      expect(() => lib.list({ query: s })).not.toThrow();
    expect(lib.list().total).toBe(4);
    expect(ids('100%')).toEqual(['Nephrons']);
  });
  it('reads dates', () => {
    expect(parseQuery('created:2026-12', t).created).toEqual([
      new Date(2026, 11, 1).getTime(),
      new Date(2027, 0, 1).getTime(),
    ]);
    expect(ids('updated:today').length).toBe(4);
    expect(ids('created:2025').length).toBe(0);
  });
});

describe('files and safety copies', () => {
  it('keeps the same picture once', () => {
    const a = lib.addFile(Uint8Array.from([1, 2, 3]), { kind: 'picture', mime: 'image/png' });
    const b = lib.addFile(Uint8Array.from([1, 2, 3]), { kind: 'picture', mime: 'image/png' });
    expect(b.id).toBe(a.id);
    expect(existsSync(lib.filePath(a.id, 'image/png'))).toBe(true);
    expect(readdirSync(path.join(lib.files, a.id.slice(0, 2)))).toHaveLength(1);
  });
  it('makes a copy that opens and holds everything', async () => {
    const n = lib.createNote({ title: 'A', doc: doc('one') });
    const file = await lib.backupNow();
    lib.saveNote(n.id, { doc: doc('two') }, n.rev);
    const other = mkdtempSync(path.join(dir, 'r-'));
    const { copyFileSync } = await import('node:fs');
    copyFileSync(file, path.join(other, 'library.db'));
    const back = new Library(other);
    expect(back.readNote(n.id).doc).toEqual(doc('one'));
    back.close();
  });
  it('thins old copies: 7 days, 8 weeks, 12 months', () => {
    const names = Array.from(
      { length: 400 },
      (_, i) => `library-${new Date(Date.parse('2026-12-22') - i * 86_400_000).toISOString().slice(0, 10)}.db`,
    );
    const gone = new Set(tooMany(names));
    const kept = names.filter((n) => !gone.has(n));
    expect(kept.slice(0, 7)).toEqual(names.slice(0, 7));
    expect(kept.length).toBeGreaterThan(18);
    expect(kept.length).toBeLessThan(28);
    expect(tooMany(kept)).toEqual([]);
  });
});

describe('when the power goes', () => {
  it('a killed program loses nothing that was saved, and the library opens again', async () => {
    const folder = mkdtempSync(path.join(dir, 'k-'));
    const script = path.join(dir, 'writer.mts');
    writeFileSync(
      script,
      `import { Library } from ${JSON.stringify(pathToFileURL(path.resolve('src/main/library/library.ts')).href)};
      const lib = new Library(${JSON.stringify(folder)}); const n = lib.createNote({ id: 'n', title: 'K' }); let rev = n.rev;
      for (let i = 1; ; i += 1) { const r = lib.saveNote('n', { doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'save ' + i + ' ' + 'x'.repeat(20000) }] }] } }, rev); rev = r.rev; process.stdout.write(i + '\\n'); }`,
    );
    for (let round = 0; round < 3; round += 1) {
      rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
      // One process, so that killing it stops the writing itself, on Windows too.
      const child = spawn(process.execPath, ['--import', 'tsx', script], { stdio: ['ignore', 'pipe', 'pipe'] });
      let last = 0;
      let err = '';
      child.stderr.on('data', (d) => {
        err += d;
      });
      await new Promise<void>((resolve, reject) => {
        child.stdout.on('data', (d) => {
          const lines = String(d).trim().split('\n');
          last = Number(lines[lines.length - 1]) || last;
          if (last > 40 + round * 13) {
            child.kill('SIGKILL'); // the exit, below, comes once it has let go of the file
          }
        });
        child.on('exit', () => (last ? resolve() : reject(new Error(err.slice(0, 600)))));
      });
      const again = new Library(folder);
      const text = String(again.readNote('n').doc.content[0]?.content?.[0]?.text);
      expect(Number(/^save (\d+)/.exec(text)?.[1])).toBeGreaterThanOrEqual(last);
      expect((again.db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check).toBe(
        'ok',
      );
      again.close();
    }
  }, 50_000);
});

describe('empty notes', () => {
  it('only a note with no title, words, picture or tag is put into the trash', () => {
    const empty = lib.createNote({ doc: doc('   ') }).id;
    const kept = [
      lib.createNote({ title: 'A title' }).id,
      lib.createNote({ doc: doc('a word') }).id,
      lib.createNote({ tags: ['polity'] }).id,
      lib.createNote({
        doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'picture', attrs: {} }] }] },
      }).id,
    ];
    expect(lib.trashIfEmpty(empty)).toBe(true);
    expect(kept.map((id) => lib.trashIfEmpty(id))).toEqual([false, false, false, false]);
    expect(lib.trashIfEmpty('no-such-note')).toBe(false);
    expect(lib.readNote(empty).trashedAt).not.toBeNull();
    expect(lib.list().total).toBe(4);
  });
});

describe('lists', () => {
  it('puts pinned notes on top, but not where only time counts', () => {
    const old = lib.createNote({ title: 'pinned long ago', createdAt: 1000, pinnedAt: 1000 }).id;
    const now = lib.createNote({ title: 'just now' }).id;
    const ids = (r: { notes: { id: string }[] }) => r.notes.map((n) => n.id).filter((id) => id === old || id === now);
    expect(ids(lib.list())).toEqual([old, now]);
    expect(ids(lib.list({ byTimeOnly: true }))).toEqual([now, old]);
  });
});

describe('notebooks', () => {
  it('taking a notebook away keeps its notes, and tells the Drive copy about each of them', () => {
    const book = lib.saveNotebook({ name: 'Polity' });
    const ids = [1, 2].map(() => lib.createNote({ notebookId: book.id }).id);
    lib.db.exec('DELETE FROM outbox');
    lib.removeNotebook(book.id);
    expect(ids.map((id) => lib.readNote(id).notebookId)).toEqual(['inbox', 'inbox']);
    const waiting = lib.db.prepare("SELECT id FROM outbox WHERE kind = 'note'").all() as { id: string }[];
    expect(waiting.map((w) => w.id).sort()).toEqual([...ids].sort());
  });
});

describe('drawing', () => {
  const box = (strokes: number): NoteDoc => ({
    type: 'doc',
    content: [
      { type: 'drawing', attrs: { height: 200, ink: Array.from({ length: strokes }, () => ({ pts: 'x' })) } },
      { type: 'paragraph' },
    ],
  });
  it('a note that loses most of its drawing keeps a version of how it was, however soon', () => {
    const n = lib.createNote({ doc: box(25) });
    lib.saveNote(n.id, { doc: box(26) }, 1); // the first change keeps a version
    tick(1000);
    const before = lib.versions(n.id).length;
    lib.saveNote(n.id, { doc: box(20) }, 2); // a few strokes rubbed out: nothing to keep yet
    expect(lib.versions(n.id)).toHaveLength(before);
    tick(1000);
    lib.saveNote(n.id, { doc: doc('the box is gone') }, 3);
    expect(lib.versions(n.id)[0]).toMatchObject({ why: 'before a big cut' });
    expect(lib.readVersion(n.id, lib.versions(n.id)[0]!.at).content[0]?.attrs?.ink).toHaveLength(20);
  });
  it('gives the strokes kept beside an old drawing, and nothing for any other file', () => {
    const strokes = [{ tool: 'pen', colour: 'red', size: 2, pts: 'AAA' }];
    lib.keepFile('a'.repeat(32), 4, { kind: 'picture', mime: 'image/svg+xml', data: { strokes, width: 4, height: 3 } });
    lib.keepFile('b'.repeat(32), 4, { kind: 'picture', mime: 'image/png' });
    expect(lib.drawingOf('a'.repeat(32))).toEqual({ strokes, width: 4, height: 3 });
    expect(lib.drawingOf('b'.repeat(32))).toBeNull();
    expect(lib.drawingOf('c'.repeat(32))).toBeNull();
  });
});

describe('tasks', () => {
  it('are changed one by one; an empty text or a day that there is none of is not saved', () => {
    const a = lib.addTask('Revise the schedules', '2026-12-31');
    const b = lib.addTask('अध्याय 12 दोहराएँ');
    lib.saveTask(a.id, { text: '  भाग III दोहराएँ  ' });
    lib.saveTask(a.id, { text: '   ' });
    lib.saveTask(a.id, { dueOn: '2027-02-29' });
    expect(lib.tasks()).toEqual([{ ...a, text: 'भाग III दोहराएँ' }, b]);
    lib.saveTask(a.id, { dueOn: null });
    lib.saveTask(b.id, { dueOn: '2028-02-29', position: 0.5 });
    expect(lib.tasks()).toEqual([
      { ...b, dueOn: '2028-02-29', position: 0.5 },
      { ...a, text: 'भाग III दोहराएँ', dueOn: null },
    ]);
  });
  it('are removed by a mark, and come back whole', () => {
    const n = lib.createNote({ doc: doc('one') });
    const a = lib.addTask('Redraw the map', '2026-12-24', n.id);
    lib.tickTask(a.id, true);
    const before = lib.tasks();
    lib.removeTask(a.id);
    expect(lib.tasks()).toEqual([]);
    expect(lib.db.prepare('SELECT count(*) AS n FROM tasks').get()).toEqual({ n: 1 });
    lib.restoreTask(a.id);
    expect(lib.tasks()).toEqual(before);
  });
  it('a change that changes nothing leaves no time of its own', () => {
    const a = lib.addTask('Essay plan', '2026-12-24');
    const at = () => lib.db.prepare('SELECT updatedAt FROM tasks WHERE id = ?').get(a.id);
    const was = at();
    tick(5000);
    lib.saveTask(a.id, { text: 'Essay plan', dueOn: '2026-12-24', position: a.position });
    expect(at()).toEqual(was);
  });
});

describe('to-dos in notes', () => {
  const todo = (text: string, checked = false) => ({
    type: 'taskItem',
    attrs: { checked },
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  const list = (...items: ReturnType<typeof todo>[]) => ({ type: 'taskList', content: items });
  const cell = (content: ReturnType<typeof list>) => ({ type: 'tableCell', content: [content] });
  const nested = (): NoteDoc => ({
    type: 'doc',
    content: [
      list(todo('Revise schedules', true), todo('Revise schedules'), todo('')),
      { type: 'table', content: [{ type: 'tableRow', content: [cell(list(todo('नक्शा बनाएँ')))] }] },
      {
        type: 'details',
        content: [
          { type: 'detailsSummary', content: [{ type: 'text', text: 'Answer' }] },
          { type: 'detailsContent', content: [list(todo('Revise schedules'), todo('Read two editorials', true))] },
        ],
      },
    ],
  });
  const stored = (id: string) =>
    lib.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as Record<string, unknown> & { doc: string };

  it('are found in tables and in answers, by their place among all of them', () => {
    const n = lib.createNote({ title: 'Plan', doc: nested() });
    const untitled = lib.createNote({ doc: { type: 'doc', content: [list(todo('Buy paper'))] } });
    lib.createNote({ doc: { type: 'doc', content: [list(todo('All done', true))] } });
    lib.trash([lib.createNote({ doc: { type: 'doc', content: [list(todo('In the trash'))] } }).id]);
    tick(1000);
    lib.saveNote(untitled.id, { title: '', page: { paper: 'ruled' } }, 1);
    expect(lib.noteTodos()).toEqual([
      { noteId: untitled.id, title: 'Buy paper', items: [{ place: 0, text: 'Buy paper' }] },
      {
        noteId: n.id,
        title: 'Plan',
        items: [
          { place: 1, text: 'Revise schedules' },
          { place: 3, text: 'नक्शा बनाएँ' },
          { place: 4, text: 'Revise schedules' },
        ],
      },
    ]);
  });
  it('reading them changes nothing', () => {
    const n = lib.createNote({ doc: nested() });
    const was = stored(n.id);
    tick(60 * 60_000);
    lib.noteTodos();
    lib.noteTodos();
    lib.heads([n.id]);
    expect(stored(n.id)).toEqual(was);
    expect(lib.versions(n.id)).toEqual([]);
  });
  it('ticking one changes that tick and nothing else, with its rev', () => {
    const n = lib.createNote({ doc: nested() });
    const was = stored(n.id).doc;
    tick(1000);
    expect(lib.tickTodo(n.id, 4, 'Revise schedules', true)).toBe(true);
    const expected = JSON.parse(was) as NoteDoc;
    expected.content[2]!.content![1]!.content![0]!.content![0]!.attrs = { checked: true };
    expect(stored(n.id).doc).toBe(JSON.stringify(expected));
    expect(stored(n.id).rev).toBe(2);
    // Taken off again, the note is as it was, letter for letter.
    expect(lib.tickTodo(n.id, 4, 'Revise schedules', false)).toBe(true);
    expect(stored(n.id).doc).toBe(was);
  });
  it('finds it again in a note that changed meanwhile, or answers that it cannot', () => {
    const n = lib.createNote({ doc: nested() });
    const moved = nested();
    moved.content.unshift(list(todo('A new first one'), todo('नक्शा बनाएँ', true)));
    lib.saveNote(n.id, { doc: moved }, 1);
    // The one with these words that is still open, not the ticked one that stands at that place now.
    expect(lib.tickTodo(n.id, 3, 'नक्शा बनाएँ', true)).toBe(true);
    expect(lib.noteTodos()[0]!.items.map((i) => i.text)).not.toContain('नक्शा बनाएँ');
    const rev = stored(n.id).rev;
    expect(lib.tickTodo(n.id, 0, 'Words that are gone', true)).toBe(false);
    expect(lib.tickTodo('no such note', 0, 'A new first one', true)).toBe(false);
    expect(stored(n.id).rev).toBe(rev);
    lib.trash([n.id]);
    expect(lib.tickTodo(n.id, 0, 'A new first one', true)).toBe(false);
  });
  it('of two with the same words, the one at its place is ticked', () => {
    const n = lib.createNote({ doc: { type: 'doc', content: [list(todo('same'), todo('same'))] } });
    lib.tickTodo(n.id, 1, 'same', true);
    expect(lib.noteTodos()[0]!.items).toEqual([{ place: 0, text: 'same' }]);
  });
  it('says how many notes with open to-dos are not listed', () => {
    lib.tx(() => {
      for (let i = 0; i < 200; i += 1) lib.createNote({ doc: { type: 'doc', content: [list(todo(`Read ${i}`))] } });
    });
    expect([lib.noteTodos().length, lib.moreTodoNotes()]).toEqual([200, 0]);
    const [first] = [1, 2].map(() => lib.createNote({ doc: { type: 'doc', content: [list(todo('One more'))] } }));
    lib.createNote({ doc: { type: 'doc', content: [list(todo('Done', true))] } });
    expect([lib.noteTodos().length, lib.moreTodoNotes()]).toEqual([200, 2]);
    lib.trash([first!.id]);
    expect(lib.moreTodoNotes()).toBe(1);
  });
  it('gives the rows of notes by their ids, without those in the trash', () => {
    const a = lib.createNote({ title: 'A' });
    const b = lib.createNote({ title: 'B' });
    const c = lib.createNote({ title: 'C' });
    lib.trash([b.id]);
    expect(lib.heads([c.id, b.id, 'never written', a.id]).map((n) => n.title)).toEqual(['C', 'A']);
  });
});
