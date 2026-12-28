/* Phase 04: ordering, tags, removing and bringing back, a second copy, and long lists. The notes come from a
   made-up old library where it matters, with old times and records, and no change here may touch them. */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Library } from '../src/main/library/library';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import { textDoc } from '../src/shared/doc/types';
import { WITH_ID } from '../src/shared/doc/ids';
import { id, oldNote, png, START } from './fixtures/old';
import { bring, dir, lib } from './fixtures/oldRun';

const DAY = 86_400_000;
const nodes = (d: DocNode): DocNode[] => [d, ...(d.content ?? []).flatMap(nodes)];
const many = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    oldNote(i + 1, {
      title: `Old note ${String(i + 1).padStart(3, '0')}`,
      body: `The **Council of States**, part ${i + 1}.`,
      notebookId: i % 2 ? 'nb-polity' : 'nb-inbox',
      tags: i % 3 ? ['polity'] : ['polity/parliament', 'revise'],
      createdAt: START - (i + 1) * DAY,
      updatedAt: START - (i + 1) * DAY + 5,
    }),
  );
/* Each old note comes in a write of its own and waits for the disk. On a slow one 450 of them take longer than
   a test may, and what is asked here is not how they come: so only while they come, nobody waits for it. */
const old = async () => {
  lib.db.exec('PRAGMA synchronous = OFF');
  await bring({
    notes: many(450),
    notebooks: [{ id: 'nb-polity', name: 'Polity', createdAt: 77 }],
    meta: { spaces: { v: 1, items: [{ id: 's1', name: 'Prelims', notebookIds: ['nb-polity'] }] } },
  });
  lib.db.exec('PRAGMA synchronous = FULL');
};

/** All that moving, ordering, tagging, renaming and hiding must leave as it was. */
const untouched = () => ({
  notes: lib.db.prepare('SELECT id, title, doc, rev, createdAt, updatedAt FROM notes ORDER BY id').all(),
  versions: lib.db.prepare('SELECT noteId, at, title, hex(doc) AS doc, why FROM versions ORDER BY noteId, at').all(),
  legacy: lib.db.prepare('SELECT * FROM legacy ORDER BY kind, oldId').all(),
});
const places = () => ({
  books: lib.db
    .prepare('SELECT id, name, spaceId, position, deletedAt IS NULL AS here FROM notebooks ORDER BY id')
    .all(),
  spaces: lib.db.prepare('SELECT id, name, position, deletedAt IS NULL AS here FROM spaces ORDER BY id').all(),
  tags: lib.db.prepare('SELECT * FROM tags ORDER BY path').all(),
  links: lib.db.prepare('SELECT * FROM note_tags ORDER BY noteId, tag').all(),
  notes: lib.db.prepare('SELECT id, notebookId, pinnedAt, trashedAt IS NULL AS here FROM notes ORDER BY id').all(),
});
const count = (query: string) => lib.list({ query }).total;

describe('lists', () => {
  it('reach every note brought from an old library, a page at a time', async () => {
    await old();
    const first = lib.list({}, 'updated', 200);
    expect(first.total).toBe(450);
    expect(first.notes).toHaveLength(200);
    const all = [
      ...first.notes,
      ...lib.list({}, 'updated', 200, 200).notes,
      ...lib.list({}, 'updated', 200, 400).notes,
    ];
    expect(new Set(all.map((n) => n.id)).size).toBe(450);
    expect(all.at(-1)!.title).toBe('Old note 450');
    expect(lib.listIds({}, 'updated')).toEqual(all.map((n) => n.id));
    expect(all[0]!.tags).toEqual(['polity/parliament', 'revise']);
    expect(lib.list({ notebookId: 'nb-polity' }).total).toBe(225);
    expect(lib.list({ spaceId: 's1' }).total).toBe(225);
    expect(lib.listIds({ tag: 'polity' })).toHaveLength(450);
  });
  it('asked for its number only, it says the same number and does not read the notes for rows', async () => {
    await old();
    for (const where of [{}, { notebookId: 'nb-polity' }, { clips: true }, { query: 'council' }, { trashed: true }]) {
      const told = lib.list(where, 'updated', 0);
      expect(told.notes).toEqual([]);
      expect(told.total, JSON.stringify(where)).toBe(lib.list(where, 'updated', 200).total);
    }
    const asked: string[] = [];
    const { all } = lib as unknown as { all: (sql: string, ...values: unknown[]) => unknown[] };
    (lib as unknown as { all: typeof all }).all = (sql, ...values) => {
      asked.push(sql);
      return Reflect.apply(all, lib, [sql, ...values]);
    };
    lib.list({}, 'updated', 0);
    lib.list({ clips: true }, 'updated', 200);
    expect(asked.filter((sql) => sql.includes('ORDER BY'))).toEqual([]);
  });
  it('a filter finds by the words of the search and keeps the order of the list', async () => {
    await old();
    const found = lib.list({ query: 'council part tag:revise', keepOrder: true }, 'updated', 500);
    expect(found.total).toBe(150);
    const times = found.notes.map((n) => n.updatedAt);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(lib.list({ query: 'ouncil', keepOrder: true }, 'title').notes[0]!.title).toBe('Old note 001');
    expect(lib.listIds({ clips: true })).toEqual([]);
  });
});

describe('order and places', () => {
  it('spaces, notebooks and tags stand where they are put; the Inbox stays first', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((name) => lib.saveNotebook({ name }).id) as [string, string, string];
    lib.order('notebooks', [c, 'inbox', a, b]);
    expect(lib.notebooks().map((n) => n.name)).toEqual(['Inbox', 'C', 'A', 'B']);
    const [s, t] = ['S', 'T'].map((name) => lib.saveSpace({ name }).id) as [string, string];
    lib.order('spaces', [t, s]);
    expect(lib.spaces().map((x) => x.name)).toEqual(['T', 'S']);
    lib.createNote({ tags: ['alpha', 'beta', 'gamma'] });
    lib.order('tags', ['gamma', 'alpha']);
    expect(lib.tags().map((x) => x.path)).toEqual(['gamma', 'alpha', 'beta']);
  });
  it('a notebook removed gives its notes to the Inbox, and comes back with those that are still there', async () => {
    await old();
    const before = untouched();
    lib.trash([id(2)]);
    const ids = lib.removeNotebook('nb-polity');
    expect(ids).toHaveLength(225);
    expect(lib.notebooks().map((b) => b.name)).toEqual(['Inbox']);
    expect(lib.readNote(id(2)).notebookId).toBe('inbox');
    const other = lib.saveNotebook({ name: 'Other' }).id;
    lib.move([id(4)], other);
    // New in the removed notebook, or moved there: it must not vanish from sight.
    expect(lib.createNote({ notebookId: 'nb-polity' }).notebookId).toBe('inbox');
    expect(lib.move([id(6)], 'nb-polity')).toEqual([]);
    lib.bringNotebookBack('nb-polity', ids);
    expect(lib.readNote(id(2))).toMatchObject({ notebookId: 'nb-polity' });
    expect(lib.readNote(id(2)).trashedAt).not.toBeNull();
    expect(lib.readNote(id(4)).notebookId).toBe(other);
    expect(lib.notebooks().find((b) => b.id === 'nb-polity')!.count).toBe(223);
    expect(untouched().notes.filter((n) => before.notes.some((x) => x.id === n.id))).toEqual(before.notes);
    expect(untouched().legacy).toEqual(before.legacy);
    expect(untouched().versions).toEqual(before.versions);
  });
  it('a space removed leaves its notebooks without a space, and takes them again', async () => {
    await old();
    const before = { ...untouched(), p: places() };
    expect(lib.removeSpace('s1')).toEqual(['nb-polity']);
    expect(lib.spaces()).toEqual([]);
    expect(lib.notebooks().find((b) => b.id === 'nb-polity')!.spaceId).toBeNull();
    lib.bringSpaceBack('s1', ['nb-polity']);
    expect({ ...untouched(), p: places() }).toEqual(before);
  });
  it('a removed space is not filled again by bringing the old notes in a second time', async () => {
    await old();
    lib.removeSpace('s1');
    await bring({
      notes: many(2),
      notebooks: [{ id: 'nb-new', name: 'New there' }],
      meta: { spaces: { v: 1, items: [{ id: 's1', name: 'Prelims', notebookIds: ['nb-new'] }] } },
    });
    expect(lib.notebooks().map((b) => [b.name, b.spaceId])).toContainEqual(['New there', null]);
  });
});

describe('many notes at once', () => {
  it('move, pin, trash and restore answer what they changed, and no note, version or old record changes', async () => {
    await old();
    const start = { ...untouched(), p: places() };
    const ids = [id(1), id(2), id(3), 'no-such-note'];
    lib.pin([id(1)], true);
    const pinned = places();
    const moved = lib.move(ids, 'nb-polity');
    expect(moved.map((m) => m.id)).toEqual([id(1), id(3)]);
    const pins = lib.pin(ids, true);
    expect(pins.map((p) => p.id)).toEqual([id(2), id(3)]);
    expect(lib.trash(ids)).toEqual([id(1), id(2), id(3)]);
    expect(lib.trash(ids)).toEqual([]);
    expect(untouched()).toEqual({ notes: start.notes, versions: start.versions, legacy: start.legacy });
    lib.restore(ids);
    lib.setPins(pins);
    lib.moveBack(moved, 'nb-polity');
    expect(places()).toEqual(pinned);
    expect(untouched()).toEqual({ notes: start.notes, versions: start.versions, legacy: start.legacy });
  });
});

describe('taking back', () => {
  it('a move goes back as one step, but for notes that were put somewhere else since', async () => {
    await old();
    const other = lib.saveNotebook({ name: 'Other' }).id;
    const third = lib.saveNotebook({ name: 'Third' }).id;
    const before = places().notes;
    const moved = lib.move(lib.listIds({}), other);
    expect(moved).toHaveLength(450);
    lib.move([id(3)], third);
    lib.moveBack(moved, other);
    expect(lib.readNote(id(3)).notebookId).toBe(third);
    const rest = (notes: typeof before) => notes.filter((n) => n.id !== id(3));
    expect(rest(places().notes)).toEqual(rest(before));
    // Its old notebook was deleted meanwhile: it must not go where nobody can see it.
    const again = lib.move([id(2)], other);
    lib.removeNotebook('nb-polity');
    lib.moveBack(again, other);
    expect(lib.readNote(id(2)).notebookId).toBe('inbox');
  });
  it('notes restored go back into the trash as they lay, and what went together stands together on top', async () => {
    await old();
    lib.trash([id(9)]);
    lib.trash([id(300), id(2), id(150)]);
    const lay = lib.db.prepare('SELECT id, trashedAt FROM notes ORDER BY id').all();
    const inTrash = () => lib.list({ trashed: true }).notes.map((n) => n.id);
    expect(inTrash()).toEqual([id(2), id(150), id(300), id(9)]);
    const back = lib.restore(lib.listIds({ trashed: true }));
    expect(inTrash()).toEqual([]);
    lib.trashAgain(back);
    expect(lib.db.prepare('SELECT id, trashedAt FROM notes ORDER BY id').all()).toEqual(lay);
  });
  it('a program killed in the middle leaves no note half done, whatever it did to all of them', async () => {
    // It writes without a pause. If each write waited for the disk, the tests beside this one would wait too.
    // Whether a write is whole after a kill does not hang on that: the system still has what was written.
    const folder = mkdtempSync(path.join(dir, 'k-'));
    const script = path.join(dir, 'many.mts');
    writeFileSync(
      script,
      `import { Library } from ${JSON.stringify(pathToFileURL(path.resolve('src/main/library/library.ts')).href)};
      const lib = new Library(${JSON.stringify(folder)}); lib.db.exec('PRAGMA synchronous = OFF');
      if (!lib.list({}).total) lib.tx(() => { lib.saveNotebook({ id: 'b', name: 'B' });
        for (let i = 0; i < 600; i += 1) lib.createNote({ title: 'Note ' + i, tags: ['x'] }); });
      const ids = [...lib.listIds({}), ...lib.listIds({ trashed: true })];
      lib.restore(ids); lib.move(ids, 'inbox'); if (lib.list({ tag: 'all' }).total) lib.removeTagEverywhere('all');
      process.stdout.write('go\\n');
      for (;;) { const m = lib.move(ids, 'b'); const c = lib.tagNotes(ids, 'all'); lib.trash(ids);
        lib.trashAgain(lib.restore(ids)); lib.restore(ids); lib.undoTags(c); lib.moveBack(m, 'b'); }`,
    );
    for (const ms of [30, 90, 170, 260, 400]) {
      const child = spawn(process.execPath, ['--import', 'tsx', script], { stdio: ['ignore', 'pipe', 'ignore'] });
      const over = new Promise((done) => {
        child.on('exit', done);
      });
      await new Promise<void>((done) => {
        child.stdout.once('data', () => done());
      });
      await new Promise((done) => {
        setTimeout(done, ms);
      });
      child.kill('SIGKILL');
      await over;
      const after = new Library(folder);
      const states = after.db
        .prepare(
          `SELECT DISTINCT notebookId, trashedAt IS NULL AS here, (SELECT group_concat(tag) FROM note_tags WHERE noteId = n.id) AS tags,
           (SELECT extra FROM find WHERE noteId = n.id) AS words FROM notes n`,
        )
        .all();
      expect(states).toHaveLength(1);
      expect(String(states[0]!.words).trim()).toBe(String(states[0]!.tags).replace(',', ' '));
      after.close();
    }
  }, 50_000);
});

describe('tags', () => {
  it('many notes get one at once, and lose only what they got', async () => {
    await old();
    const start = untouched();
    const before = places();
    const ids = lib.listIds({});
    const change = lib.tagNotes(ids, '#revise');
    expect(change).toMatchObject({ notes: 300, made: [] });
    expect(count('tag:revise')).toBe(450);
    const made = lib.tagNotes(ids.slice(0, 2), 'new one');
    expect(count('new')).toBe(2);
    lib.undoTags(made);
    lib.undoTags(change);
    expect(places()).toEqual(before);
    expect([count('tag:revise'), count('new')]).toEqual([150, 0]);
    expect(untouched()).toEqual(start);
  });
  it('renaming takes the tags inside along, and two that meet become one', async () => {
    await old();
    lib.createNote({ tags: ['polity', 'Polity', 'gs2/parliament', 'polity_x'] });
    const start = untouched();
    const before = places();
    const change = lib.renameTag('polity', 'gs2');
    expect(lib.tags().map((t) => [t.path, t.count])).toEqual([
      ['Polity', 1],
      ['gs2', 301],
      ['gs2/parliament', 151],
      ['polity_x', 1],
      ['revise', 150],
    ]);
    expect(change.notes).toBe(451);
    expect([count('tag:gs2'), count('tag:polity')]).toEqual([451, 1]);
    lib.undoTags(change);
    expect(places()).toEqual(before);
    expect(count('tag:polity')).toBe(451);
    expect(untouched()).toEqual(start);
  });
  it('renaming into itself, to nothing or to the same name keeps every tag', () => {
    const n = lib.createNote({ tags: ['a', 'a/b'] }).id;
    expect(lib.renameTag('a', ' / ').off).toEqual([]);
    expect(lib.renameTag('a', 'a').off).toEqual([]);
    const change = lib.renameTag('a', 'a/b');
    expect(lib.readNote(n).tags).toEqual(['a/b', 'a/b/b']);
    lib.undoTags(change);
    expect(lib.readNote(n).tags).toEqual(['a', 'a/b']);
  });
  it('a tag taken off everywhere leaves the tags inside it, and comes back where it was', async () => {
    await old();
    lib.order('tags', ['revise', 'polity']);
    const start = untouched();
    const before = places();
    const change = lib.removeTagEverywhere('polity');
    expect(change.notes).toBe(300);
    expect(lib.tags().map((t) => t.path)).toEqual(['revise', 'polity/parliament']);
    lib.undoTags(change);
    expect(places()).toEqual(before);
    expect(untouched()).toEqual(start);
  });
});

describe('a second copy', () => {
  it('has the words, tags, look, pictures and comments, with ids of its own, and leaves the first as it was', async () => {
    await bring({
      notes: [
        oldNote(1, {
          title: 'Parliament',
          body: `## Two houses\n\nThe Council of States\n\n![map](attachments/${id(9)}.png)\n\n[[Parliament]]`,
          tags: ['polity'],
          pinned: true,
          pageStyle: 'ruled',
          comments: [{ id: 'c1', quote: 'Council', text: 'Also called the upper house', createdAt: 9 }],
        }),
      ],
      files: [{ id: id(9), bytes: png(1), type: 'image/png', name: 'map.png' }],
    });
    const start = untouched();
    const first = lib.readNote(id(1));
    const copy = lib.readNote(lib.duplicate(id(1)));
    expect(copy).toMatchObject({
      title: 'Parliament (copy)',
      tags: ['polity'],
      page: { paper: 'ruled' },
      notebookId: first.notebookId,
      pinnedAt: null,
      trashedAt: null,
    });
    expect(copy.createdAt).toBeGreaterThan(first.updatedAt);
    const bids = (d: NoteDoc) => nodes(d).flatMap((n) => (typeof n.attrs?.bid === 'string' ? [n.attrs.bid] : []));
    const blocks = nodes(copy.doc).filter((n) => WITH_ID.includes(n.type));
    expect(blocks.length).toBeGreaterThan(2);
    expect(new Set(bids(copy.doc)).size).toBe(blocks.length);
    expect(bids(copy.doc).filter((b) => bids(first.doc).includes(b))).toEqual([]);
    const marks = (d: NoteDoc) =>
      nodes(d).flatMap((n: DocNode) =>
        (n.marks ?? []).filter((m) => m.type === 'comment').map((m) => String(m.attrs?.id)),
      );
    const comments = (noteId: string) =>
      lib.db.prepare('SELECT id, text FROM comments WHERE noteId = ?').all(noteId) as { id: string; text: string }[];
    expect(marks(copy.doc)).toEqual(comments(copy.id).map((c) => c.id));
    expect(comments(copy.id).map((c) => c.text)).toEqual(comments(id(1)).map((c) => c.text));
    expect(marks(copy.doc)).not.toEqual(marks(first.doc));
    const files = (noteId: string) => lib.db.prepare('SELECT fileId FROM note_files WHERE noteId = ?').all(noteId);
    expect(files(copy.id)).toEqual(files(id(1)));
    expect(files(copy.id)).toHaveLength(1);
    expect(lib.db.prepare('SELECT count(*) AS n FROM files').get()).toEqual({ n: 1 });
    expect(untouched().notes.filter((n) => n.id === id(1))).toEqual(start.notes);
    expect(untouched().legacy).toEqual(start.legacy);
  });
  it('turns a link into the note itself round to the copy, and names a note without a title by its first line', () => {
    const doc: NoteDoc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { bid: 'h1', level: 2 }, content: [{ type: 'text', text: 'Top' }] },
        {
          type: 'paragraph',
          attrs: { bid: 'p1' },
          content: [{ type: 'noteLink', attrs: { id: 'self', title: 'Top', anchor: 'h1' } }],
        },
      ],
    };
    lib.createNote({ id: 'self', doc });
    const copy = lib.readNote(lib.duplicate('self'));
    const link = nodes(copy.doc).find((n) => n.type === 'noteLink')!;
    expect(link.attrs).toMatchObject({ id: copy.id, anchor: copy.doc.content[0]!.attrs!.bid });
    expect(copy.title).toBe('Top (copy)');
    expect(lib.readNote('self').doc).toEqual(doc);
    expect(lib.readNote(lib.duplicate(lib.createNote({ doc: textDoc('') }).id)).title).toBe('Untitled (copy)');
  });
});
