/* What stands beside the old notes, and bringing them in a second time: nothing doubled, nothing lost. */
import { describe, expect, it } from 'vitest';
import type { Library } from '../src/main/library/library';
import { textDoc } from '../src/shared/doc/types';
import { id, oldNote, png, START, type Shape } from './fixtures/old';
import { backups, bring, everything, legacy, lib, nodes, openAt, stroke } from './fixtures/oldRun';

describe('beside the notes', () => {
  const shape = (): Shape => ({
    notes: [oldNote(1, { title: 'A', notebookId: 'nb-x' }), oldNote(2, { title: 'B', notebookId: 'nb-unknown' })],
    notebooks: [
      { id: 'nb-inbox', name: 'Inbox' },
      { id: 'nb-x', name: 'Polity' },
      { id: 'nb-y', name: 'Ethics' },
      { id: 'nb-z', name: 'History' },
    ],
    meta: {
      notebookOrder: ['nb-z', 'nb-y', 'nb-x'],
      spaces: {
        v: 1,
        items: [
          { id: 's1', name: 'Prelims', notebookIds: ['nb-y', 'nb-z'], pinnedNoteIds: [id(2)] },
          { id: 's2', name: 'Mains', notebookIds: ['nb-y'], pinnedNoteIds: [] },
        ],
      },
      savedSearches: ['tag:polity', '"money bill"'],
      scratchpads: [
        { id: 'p1', title: 'Today', text: 'Buy a pen' },
        { id: 'p2', title: 'Ideas', text: 'Water' },
      ],
      seeded: true,
      homeLayout: ['quick'],
      geminiConfig: { apiKey: 'made-up' },
      somethingNew: { apiKey: 'made-up' },
    },
  });
  it('notebooks, spaces, searches and pads find their place', async () => {
    const own = lib.saveNotebook({ name: 'polity' });
    lib.saveSetting('scratchPad', 'typed here');
    const r = await bring(shape());
    expect(lib.notebooks().map((b) => b.name)).toEqual(['Inbox', 'polity', 'History', 'Ethics']);
    expect(lib.readNote(id(1)).notebookId).toBe(own.id);
    expect(lib.readNote(id(2))).toMatchObject({ notebookId: 'inbox', pinnedAt: START + 5003 });
    const spaceOf = (name: string) =>
      lib.spaces().find((s) => s.id === lib.notebooks().find((b) => b.name === name)!.spaceId)?.name;
    expect([spaceOf('Ethics'), spaceOf('History'), spaceOf('polity')]).toEqual(['Prelims', 'Prelims', undefined]);
    expect(lib.settings().scratchPads).toEqual([
      { id: 'first', title: 'Scratch pad', text: 'typed here' },
      { id: 'p1', title: 'Today', text: 'Buy a pen' },
      { id: 'p2', title: 'Ideas', text: 'Water' },
    ]);
    expect(
      lib.db
        .prepare('SELECT query FROM searches ORDER BY position')
        .all()
        .map((s) => s.query),
    ).toEqual(['tag:polity', '"money bill"']);
    expect(r).toMatchObject({ notebooks: 2, spaces: 2, searches: 2, pads: 2 });
  });
  it('a key never comes along, not even into legacy or the report', async () => {
    const r = await bring(shape());
    expect(everything()).not.toContain('made-up');
    expect(everything()).not.toContain('apiKey');
    expect(r.unknown).toEqual(['meta.geminiConfig', 'meta.somethingNew']);
    expect(legacy('meta', 'homeLayout')).toEqual([['quick']]);
  });
  it('what was changed here stays: a notebook that was removed, a pad, a task', async () => {
    const s = {
      ...shape(),
      tasks: [
        { id: 't1', text: 'Mine', done: false },
        { id: 't2', text: 'Other', done: false },
      ],
    };
    await bring(s);
    lib.removeNotebook('nb-y');
    lib.saveSetting('scratchPads', [
      { id: 'p1', title: 'Today', text: 'mine now' },
      { id: 'p2', title: 'Ideas', text: 'Water' },
    ]);
    lib.tickTask('t1', true);
    s.meta!.scratchpads = [
      { id: 'p1', title: 'Today', text: 'theirs' },
      { id: 'p2', title: 'Ideas', text: 'Water, and more' },
    ];
    s.tasks = [
      { id: 't1', text: 'Mine, changed', done: false },
      { id: 't2', text: 'Other', done: true, doneAt: 9 } as never,
    ];
    s.notes = [...s.notes!, oldNote(3, { title: 'New', notebookId: 'nb-y' })];
    await bring(s);
    expect(lib.notebooks().some((b) => b.name === 'Ethics')).toBe(false);
    expect(lib.readNote(id(3)).notebookId).toBe('inbox');
    expect((lib.settings().scratchPads as { title: string; text: string }[]).map((p) => [p.title, p.text])).toEqual([
      ['Today', 'mine now'],
      ['Ideas', 'Water, and more'],
      ['Today (from the old Aven)', 'theirs'],
    ]);
    expect(lib.tasks().map((x) => [x.text, x.doneAt !== null])).toEqual([
      ['Mine', true],
      ['Other', true],
    ]);
  });
  it('a task that was typed over, given a day or removed here stays so, and no row goes', async () => {
    const old = ['t1', 't2', 't3', 't4'].map((t) => ({ id: t, text: `Old ${t}`, done: false, dueDate: '2026-12-24' }));
    const s = { ...shape(), tasks: old };
    await bring(s);
    lib.saveTask('t1', { text: 'Typed over' });
    lib.saveTask('t2', { dueOn: '2027-01-05' });
    lib.removeTask('t3');
    s.tasks = old.map((t) => ({ ...t, text: `${t.text}, changed there` }));
    await bring(s);
    expect(lib.tasks().map((t) => [t.id, t.text, t.dueOn])).toEqual([
      ['t1', 'Typed over', '2026-12-24'],
      ['t2', 'Old t2', '2027-01-05'],
      ['t4', 'Old t4, changed there', '2026-12-24'],
    ]);
    expect(lib.db.prepare('SELECT text, deletedAt IS NOT NULL AS gone FROM tasks WHERE id = ?').get('t3')).toEqual({
      text: 'Old t3',
      gone: 1,
    });
  });
});

describe('again', () => {
  const full = (): Shape => ({
    notes: [
      oldNote(1, {
        title: 'One',
        body: `text ![](attachments/${id(9)}.png)`,
        comments: [{ id: 'c', quote: 'text', text: 'c' }],
      }),
      oldNote(2, { title: 'Two', body: 'second' }),
      oldNote(3),
    ],
    notebooks: [{ id: 'nb-x', name: 'Polity' }],
    tasks: [{ id: 't1', text: 'T', done: false }],
    meta: {
      savedSearches: ['a'],
      scratchpads: [{ id: 'p', title: 'P', text: 'x' }],
      spaces: { items: [{ id: 's', name: 'S', notebookIds: ['nb-x'] }] },
    },
    files: [
      { id: id(9), mime: 'image/png', bytes: png(1) },
      { id: id(7), kind: 'drawing', width: 9, height: 9, strokes: [stroke] },
      { id: id(6), kind: 'document', name: 'Syllabus.pdf', mime: 'application/pdf', bytes: png(2) },
      { id: `rev:${id(1)}`, kind: 'revisions', noteId: id(1), list: [{ at: 1, title: 'x', body: 'old' }] },
    ],
  });
  const change = (shape: Shape, n: number, more: object): Shape => ({
    ...shape,
    notes: shape.notes!.map((x) => (x.id === id(n) ? { ...x, ...more } : x)),
  });

  it('gives the same library, and not even one more safety copy', async () => {
    const first = await bring(full());
    expect(backups()).toEqual([expect.stringMatching(/^before-bringing-in-\d+\.db$/)]);
    expect(first.documents).toEqual(['Syllabus.pdf']);
    expect(first.loose).toBe(1);
    const before = everything();
    const again = await bring(full());
    expect(everything()).toBe(before);
    expect(backups()).toHaveLength(1);
    expect(again.notes).toMatchObject({ added: 0, here: 2, empty: 1 });
    expect(again.documents).toEqual(['Syllabus.pdf']);
  });
  it('changed there, not here: the new text goes over the old one, which stays in History', async () => {
    await bring(full());
    lib.move([id(2)], 'nb-x');
    const later = change(full(), 2, { title: 'Two, later', body: 'second, and more', updatedAt: START + 9000 });
    const r = await bring(later);
    expect(r.notes).toMatchObject({ renewed: 1, beside: 0, here: 1, checked: 1 });
    expect(lib.readNote(id(2))).toMatchObject({
      title: 'Two, later',
      firstLine: 'second, and more',
      updatedAt: START + 9000,
      notebookId: 'nb-x',
    });
    expect(nodes(lib.readVersion(id(2), START + 5003), 'text')[0]!.text).toBe('second');
    expect(legacy('note', id(2))).toHaveLength(2);
    expect(legacy('note', id(2))[0]).toEqual(full().notes![1]);
    // And once more: still not touched here.
    const third = await bring(change(full(), 2, { body: 'third', updatedAt: START + 9900 }));
    expect(third.notes).toMatchObject({ renewed: 1, beside: 0 });
    expect(legacy('note', id(2))).toHaveLength(3);
  });
  it('changed here, not there: nothing happens', async () => {
    await bring(full());
    lib.saveNote(id(2), { doc: textDoc('mine') }, 1);
    const before = everything();
    await bring(full());
    expect(everything()).toBe(before);
  });
  it('changed in both: the old one stands beside mine, with its comments', async () => {
    await bring(full());
    lib.saveNote(id(1), { doc: textDoc('mine') }, 1);
    const mine = lib.readNote(id(1));
    const r = await bring(change(full(), 1, { body: 'text, theirs', updatedAt: START + 9000 }));
    expect(lib.readNote(id(1))).toEqual(mine);
    const other = lib.list({ query: 'theirs' }).notes[0]!;
    expect(other.title).toBe('One (from the old Aven)');
    expect(r.look).toEqual([{ noteId: other.id, why: 'beside' }]);
    const [mark] = nodes(lib.readNote(other.id).doc, 'text')[0]!.marks!;
    expect(lib.db.prepare('SELECT noteId, text FROM comments WHERE id = ?').get(String(mark!.attrs!.id))).toMatchObject(
      { noteId: other.id, text: 'c' },
    );
    // The next time that one is known too, and changes of the old one go there.
    expect((await bring(change(full(), 1, { body: 'text, theirs', updatedAt: START + 9000 }))).notes).toMatchObject({
      beside: 0,
      here: 2,
    });
    await bring(change(full(), 1, { body: 'text, last', updatedAt: START + 9900 }));
    expect(lib.readNote(other.id).firstLine).toBe('text, last');
    expect(lib.readNote(id(1))).toEqual(mine);
  });
  it('only pinned there since: no second note, although the text was changed here', async () => {
    await bring(full());
    lib.saveNote(id(1), { doc: textDoc('mine') }, 1);
    const count = lib.list().total;
    await bring(change(full(), 1, { pinned: true, updatedAt: START + 9000 }));
    expect(lib.list().total).toBe(count);
    expect(lib.readNote(id(1)).firstLine).toBe('mine');
  });
  it('a drawing that was drawn on since is shown anew, and another one that looked the same is left alone', async () => {
    const blank = (n: number) => ({ id: id(n), kind: 'drawing', width: 100, height: 80, strokes: [] as object[] });
    const notes = [70, 71].map((n) => oldNote(n, { title: `D${n}`, body: `![](attachments/${id(n)}.svg)` }));
    await bring({ notes, files: [blank(70), blank(71)] });
    const shown = (n: number) => String(nodes(lib.readNote(id(n)).doc, 'picture')[0]!.attrs!.id);
    const [a, b] = [shown(70), shown(71)];
    const at = lib.readNote(id(70)).updatedAt;
    await bring({ notes, files: [{ ...blank(70), strokes: [stroke], updatedAt: 9 }, blank(71)] });
    expect(shown(70)).not.toBe(a);
    expect(lib.fileOf(shown(70))).not.toBeNull();
    expect(shown(71)).toBe(b);
    expect(lib.readNote(id(70)).updatedAt).toBe(at);
    expect(legacy('file', id(70))).toHaveLength(2);
  });
  it('a picture that was missing and is found later is put in its place, in a note changed here too', async () => {
    const s = full();
    const [picture, ...others] = s.files!;
    await bring({ ...s, files: others });
    const doc = lib.readNote(id(1)).doc;
    lib.saveNote(id(1), { doc: { ...doc, content: [...doc.content, ...textDoc('mine').content] } }, 1);
    const at = lib.readNote(id(1)).updatedAt;
    const r = await bring({ ...s, files: [picture!, ...others] });
    const note = lib.readNote(id(1));
    expect(lib.fileOf(String(nodes(note.doc, 'picture')[0]!.attrs!.id))).not.toBeNull();
    expect(note.updatedAt).toBe(at);
    expect(JSON.stringify(note.doc)).toContain('mine');
    expect(r.files).toMatchObject({ added: 1, missing: 0 });
    // In a note nobody touched, that is not a change made here.
    expect(lib.oldRows('note', id(2))[0]!.rev).toBe(lib.readNote(id(2)).rev);
  });
  it('stopped after any step and gone on with, it ends the same as in one go', async () => {
    await bring(full());
    const whole = (l: Library) =>
      [
        ...l.db.prepare('SELECT id, title, doc, createdAt, updatedAt, rev FROM notes ORDER BY id').all(),
        ...l.db.prepare('SELECT kind, oldId, newId, record, rev FROM legacy ORDER BY kind, oldId').all(),
        ...l.db.prepare('SELECT id FROM files ORDER BY id').all(),
        ...l.db.prepare('SELECT id, noteId FROM comments ORDER BY id').all(),
      ].map((r) => JSON.stringify(r));
    const once = whole(lib);
    for (let stopAt = 1; stopAt <= 7; stopAt += 1) {
      openAt(`stop-${stopAt}`);
      let asked = 0;
      const half = await bring(full(), { stop: () => (asked += 1) >= stopAt });
      expect(half.stopped).toBe(true);
      const r = await bring(full());
      expect(r.stopped).toBe(false);
      expect(r.notes).toMatchObject({ added: 2, checked: 2, here: 0 });
      expect(whole(lib)).toEqual(once);
    }
  });
});
