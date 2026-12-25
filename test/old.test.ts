/* Bringing in old notes, on plain made-up records. The reading of a real old folder is in test/app/old.mjs. */
import { getSchema } from '@tiptap/core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { noteSchema } from '../src/editor/schema';
import { lookAt } from '../src/main/old/bring';
import { openBundle } from '../src/main/old/bundle';
import { openDrive } from '../src/main/old/drive';
import { ON_WHITE } from '../src/main/old/files';
import { placeComments } from '../src/main/old/turn';
import { CannotRead } from '../src/main/old/types';
import { textDoc, type DocNode } from '../src/shared/doc/types';
import { unpackPoints } from '../src/shared/ink/points';
import { reportText } from '../src/shared/old';
import { id, oldLibrary, oldNote, png, START, type Shape } from './fixtures/old';
import { bring, dir, legacy, lib, nodes, run, stroke } from './fixtures/oldRun';

const schema = getSchema(noteSchema());

describe('one old note', () => {
  it('keeps its id, times to the millisecond, place, tags, look, pin and record', async () => {
    const n = oldNote(1, {
      title: 'संसद',
      body: '# दो सदन\n\n- ==**लोक सभा**==: जनता का सदन',
      notebookId: 'nb-polity',
      tags: ['#polity/parliament', '#revise'],
      pinned: true,
      pageSize: 'extrawide',
      pageStyle: 'ruled',
      fontStyle: 'slab',
      textSize: 19,
      createdAt: 1767225600123,
      updatedAt: 1767225600987,
    });
    const r = await bring({ notes: [n], notebooks: [{ id: 'nb-polity', name: 'Polity', createdAt: 77 }] });
    const note = lib.readNote(id(1));
    expect(note).toMatchObject({
      title: 'संसद',
      notebookId: 'nb-polity',
      tags: ['polity/parliament', 'revise'],
      createdAt: 1767225600123,
      updatedAt: 1767225600987,
      pinnedAt: 1767225600987,
      trashedAt: null,
      rev: 1,
      page: { width: 'wide', paper: 'ruled', font: 'serif', size: 18 },
    });
    expect(legacy('note', id(1))).toEqual([n]);
    expect(lib.oldRows('note', id(1))[0]).toMatchObject({ newId: id(1), rev: 1 });
    expect(r.notes).toMatchObject({ added: 1, checked: 1, differ: 0 });
    expect(lib.list({ query: 'लोक सभा' }).total).toBe(1);
  });

  it('puts boxes and recordings at its end, and every word is still there', async () => {
    const r = await bring({
      notes: [
        oldNote(1, {
          body: 'Main text',
          boxes: [{ id: 'b', title: 'Side', body: 'At the **side**\n\n- a\n- b', x: 1, y: 2, width: 3 }],
          recordings: [{ id: id(50), name: 'Class' }, { id: id(51) }],
        }),
      ],
      files: [
        { id: id(50), kind: 'audio', mime: 'audio/webm;codecs=opus', duration: 12, name: 'Class', bytes: png(1) },
        { id: id(51), kind: 'audio', mime: 'audio/webm', bytes: png(2) },
      ],
    });
    const { doc } = lib.readNote(id(1));
    expect(doc.content.map((n) => n.type)).toEqual(['paragraph', 'callout', 'paragraph']);
    expect(doc.content[1]!.content!.map((n) => n.type)).toEqual(['paragraph', 'paragraph', 'bulletList']);
    const chips = nodes(doc, 'recording');
    expect(chips.map((c) => c.attrs!.name)).toEqual(['Class', 'Recording']);
    for (const c of chips) expect(lib.fileOf(String(c.attrs!.id))).not.toBeNull();
    expect(r.notes.checked).toBe(1);
    expect(lib.db.prepare("SELECT mime, seconds FROM files WHERE name = 'Class'").get()).toMatchObject({
      mime: 'audio/webm',
      seconds: 12,
    });
  });

  it('shows its pictures under their new ids, and finds the words read in them', async () => {
    const body = `![A chart|45%](attachments/${id(9)}.png)\n\n![gone](attachments/${id(8)}.png)\n\n[![alt\\](https://example.org/a.png)](https://example.org)`;
    const r = await bring({
      notes: [oldNote(1, { body, kind: 'clip', captureMeta: { url: 'https://example.org/page' } })],
      files: [
        {
          id: id(9),
          mime: 'image/png',
          width: 320,
          height: 180,
          bytes: png(3),
          ocr: { status: 'done', text: 'Rajya Sabha' },
        },
      ],
    });
    const note = lib.readNote(id(1));
    const [a, b, c] = nodes(note.doc, 'picture');
    expect(a!.attrs).toMatchObject({ width: 45, caption: 'A chart' });
    expect(readFileSync(lib.fileOf(String(a!.attrs!.id))!.path)).toEqual(Buffer.from(png(3)));
    expect(b!.attrs!.id).toBe(id(8));
    expect(c!.attrs!.src).toBe('https://example.org/a.png');
    expect(note).toMatchObject({ kind: 'clip', source: 'https://example.org/page' });
    expect(lib.list({ query: 'Rajya' }).total).toBe(1);
    expect(r.files).toMatchObject({ added: 1, missing: 1 });
    expect(r.look).toEqual([{ noteId: id(1), n: 1, why: 'missing' }]);
  });

  it('hangs a comment on its words, over marks and lines, and keeps one whose words are gone', async () => {
    await bring({
      notes: [
        oldNote(1, {
          body: 'The ==**Council**== of *States*\nmeets',
          comments: [
            { id: 'c1', quote: 'Council of States meets', text: 'A third retire', createdAt: 5 },
            { id: 'c2', quote: 'not there any more', text: 'Still kept', createdAt: 6 },
          ],
        }),
        oldNote(2, { body: 'Council', comments: [{ id: 'c1', quote: 'Council', text: 'The same short id' }] }),
      ],
    });
    const marked = nodes(lib.readNote(id(1)).doc, 'text')
      .filter((n) => n.marks?.some((m) => m.type === 'comment'))
      .map((n) => n.text);
    expect(marked.join('').replace(/\s+/g, ' ')).toBe('Council of Statesmeets');
    const rows = lib.db.prepare('SELECT noteId, text, createdAt FROM comments ORDER BY text').all();
    expect(rows.map((r) => ({ ...r }))).toEqual([
      { noteId: id(1), text: 'A third retire', createdAt: 5 },
      { noteId: id(1), text: 'Still kept', createdAt: 6 },
      { noteId: id(2), text: 'The same short id', createdAt: START + 1 },
    ]);
  });

  it('keeps its history, also two texts of one moment', async () => {
    const r = await bring({
      notes: [oldNote(1, { title: 'Now', body: 'the text of today' })],
      files: [
        {
          id: `rev:${id(1)}`,
          kind: 'revisions',
          noteId: id(1),
          list: [
            { id: 'a', at: 1000, title: 'First', body: '**one**' },
            { id: 'b', at: 1000, title: 'First', body: 'one, again' },
          ],
        },
      ],
    });
    expect(lib.versions(id(1)).map((v) => [v.at, v.why])).toEqual([
      [1001, 'from the old Aven'],
      [1000, 'from the old Aven'],
    ]);
    expect(nodes(lib.readVersion(id(1), 1000), 'text')[0]!.marks![0]!.type).toBe('bold');
    expect(r).toMatchObject({ versions: 2, old: { versions: 2 } });
    expect(legacy('revisions', id(1))).toHaveLength(1);
  });

  it('links to the note of that title in its own notebook, else to the one changed last', async () => {
    await bring({
      notebooks: [
        { id: 'nb-a', name: 'A' },
        { id: 'nb-b', name: 'B' },
      ],
      notes: [
        oldNote(1, { title: 'Money Bill', notebookId: 'nb-a', updatedAt: 10 }),
        oldNote(2, { title: 'Money Bill', notebookId: 'nb-b', updatedAt: 30 }),
        oldNote(3, { title: 'Money Bill', updatedAt: 40, deleted: true }),
        oldNote(4, { body: '[[Money Bill]]', notebookId: 'nb-a' }),
        oldNote(5, { body: 'see [[ money bill#Who|here]] and [[Nothing]]' }),
      ],
    });
    const to = (n: number) => nodes(lib.readNote(id(n)).doc, 'noteLink').map((l) => l.attrs!.id);
    expect(to(4)).toEqual([id(1)]);
    expect(to(5)).toEqual([id(2), null]);
    expect(lib.readNote(id(3)).trashedAt).toBe(40);
  });

  it('can be opened by the editor, whatever is in it', async () => {
    const bodies = [
      '',
      '- [ ] a\n  - b\n\n> [!tip] T\n> x\n\n| A | B |\n| - | :-: |\n| 1<br>2 | `x` |\n\n```html:live\n<b>x</b>\n```',
      `**[t](https://a.b)** ![|180px](attachments/${id(9)}.png) ^^{sub}2^^ ~~x~~ \`code here\``,
      '├── tree\n│   └── leaf\n●\nPDF text\n----->',
    ];
    const r = await bring({
      notes: bodies.map((body, i) =>
        oldNote(i, {
          title: `n${i}`,
          body,
          comments: [
            { id: 'q', quote: 'code here', text: 'c' },
            { id: 'w', quote: 'text', text: 'c' },
          ],
        }),
      ),
      files: [{ id: id(9), strokes: [stroke], width: 500, bytes: png(1) }],
    });
    for (let i = 0; i < bodies.length; i += 1) schema.nodeFromJSON(lib.readNote(id(i)).doc).check();
    expect(r.notes).toMatchObject({ added: 4, checked: 4, differ: 0 });
  });
});

describe('drawings', () => {
  it('become a picture on white, with their strokes kept', async () => {
    const drawing = {
      id: id(7),
      kind: 'drawing',
      width: 300,
      height: 200,
      strokes: [stroke, { ...stroke, tool: 'highlighter', colour: 'yellow' }],
      updatedAt: 1,
    };
    const r = await bring({
      notes: [oldNote(1, { body: `![My map|50%](attachments/${id(7)}.svg)` })],
      files: [drawing],
    });
    const [picture] = nodes(lib.readNote(id(1)).doc, 'picture');
    const file = String(picture!.attrs!.id);
    const svg = readFileSync(lib.fileOf(file)!.path, 'utf8');
    expect(svg).toContain('viewBox="0 0 300 200"');
    expect(svg.match(/<path /g)).toHaveLength(2);
    const row = lib.db.prepare('SELECT data, mime FROM files WHERE id = ?').get(file) as { data: string; mime: string };
    expect(JSON.parse(row.data)).toEqual({ strokes: drawing.strokes, width: 300, height: 200 });
    expect(r.old.drawings).toBe(1);
  });
  it('use the colours of the White theme', () => {
    const css = readFileSync('src/app/styles/tokens.css', 'utf8');
    const white = css.slice(0, css.indexOf("[data-theme='paper']"));
    const of = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(white)?.[1];
    for (const [name, hex] of Object.entries(ON_WHITE.pen)) expect(hex).toBe(of(`pen-${name}`));
    for (const name of ['pink', 'blue', 'green', 'yellow'] as const)
      expect(ON_WHITE.highlighter[name]).toBe(of(`hl-${name}`));
  });
  it('that lie over a picture are drawn on that picture', async () => {
    await bring({
      notes: [oldNote(1, { body: `![](attachments/${id(9)}.png)` })],
      files: [
        { id: id(9), mime: 'image/png', width: 640, height: 480, bytes: png(1) },
        { id: id(7), kind: 'drawing', width: 500, height: 300, strokes: [stroke], over: id(9) },
      ],
    });
    const [picture] = nodes(lib.readNote(id(1)).doc, 'picture');
    const [ink] = picture!.attrs!.ink as { pts: string; color: string }[];
    expect(ink!.color).toBe('blue');
    expect(unpackPoints(ink!.pts, 10).map((p) => [p.x, p.y])).toEqual([
      [20, 40],
      [120, 80],
    ]);
  });
});

describe('what is left out', () => {
  const shape = (): Shape => ({
    notes: [
      oldNote(1),
      oldNote(2),
      oldNote(3),
      oldNote('n-welcome', { title: 'Sample', body: 'Words added to it' }),
      oldNote(4, { title: 'Real' }),
    ],
    tasks: [
      { id: 't-draft', text: 'Sample task', done: true, doneAt: 5 },
      { id: 't1', text: 'Mine', done: false, noteId: id(4), dueDate: '2026-12-24' },
    ],
    files: [
      { id: `ink:${id(2)}`, kind: 'pageInk', noteId: id(2), strokes: [stroke] },
      {
        id: `rev:${id(3)}`,
        kind: 'revisions',
        noteId: id(3),
        list: [{ id: 'r', at: 5, title: '', body: 'was here once' }],
      },
    ],
  });
  it('is counted first', async () => {
    expect(await lookAt(oldLibrary(shape()), 'here', lib)).toEqual({
      ok: true,
      from: 'here',
      notes: 5,
      notebooks: 0,
      files: 0,
      withInk: 1,
      empty: 1,
      samples: 1,
      inTrash: 0,
      here: 0,
    });
  });
  it('is kept in legacy, and comes when it is wanted after all', async () => {
    const r = await bring(shape());
    expect(r.notes).toMatchObject({ added: 4, empty: 1, samples: 1 });
    expect(lib.has(id(1))).toBe(false);
    expect(legacy('note', id(1))).toHaveLength(1);
    // Pen marks, and words that stood there once, are not nothing.
    expect([lib.has(id(2)), lib.has(id(3))]).toEqual([true, true]);
    expect(lib.readNote('n-welcome')).toMatchObject({ title: 'Sample', trashedAt: START + 5003 });
    expect(lib.tasks()).toEqual([
      { id: 't1', text: 'Mine', noteId: id(4), dueOn: '2026-12-24', doneAt: null, position: 1 },
    ]);
    expect(legacy('task', 't-draft')).toHaveLength(1);
    expect(legacy('pageInk', id(2))).toHaveLength(1);

    const again = await bring(shape(), { leave: { empty: false, samples: false } });
    expect(again.notes).toMatchObject({ added: 1, empty: 0, here: 4 });
    expect(lib.has(id(1))).toBe(true);
    expect(legacy('note', id(1))).toHaveLength(1);
    expect(lib.tasks()).toHaveLength(2);
  });
});

describe('tasks of the old Aven', () => {
  it('come with their words, their day and whether they were done', async () => {
    const r = await bring({
      notes: [oldNote(1)],
      tasks: [
        { id: 't1', text: 'अध्याय 12 दोहराएँ', done: true, doneAt: START, dueDate: '2028-02-29' },
        { id: 't2', text: 'Money bill 110', done: false, dueDate: null },
      ],
    });
    expect(r.tasks).toBe(2);
    expect(lib.tasks().map(({ text, dueOn, doneAt }) => ({ text, dueOn, doneAt }))).toEqual([
      { text: 'Money bill 110', dueOn: null, doneAt: null },
      { text: 'अध्याय 12 दोहराएँ', dueOn: '2028-02-29', doneAt: START },
    ]);
  });
});

describe('when something goes wrong', () => {
  it('a full disk stops it with the reason, and nothing is half there', async () => {
    const notes = Array.from({ length: 40 }, (_, i) =>
      oldNote(i, { title: `T${i}`, body: 'long words '.repeat(3000) }),
    );
    await bring({ notes: notes.slice(0, 1) });
    const pages = (lib.db.prepare('PRAGMA page_count').get() as { page_count: number }).page_count;
    lib.db.exec(`PRAGMA max_page_count = ${pages + 60}`);
    await expect(bring({ notes })).rejects.toMatchObject({ errcode: 13 });
    const here = lib.list({}, 'updated', 100).total;
    expect(here).toBeGreaterThan(1);
    expect(here).toBeLessThan(40);
    expect((lib.db.prepare("SELECT count(*) AS n FROM legacy WHERE kind = 'note'").get() as { n: number }).n).toBe(
      here,
    );
    lib.db.exec('PRAGMA max_page_count = 1000000');
    const r = await bring({ notes });
    expect(r.notes.added + r.notes.here).toBe(40);
    expect(lib.list({}, 'updated', 100).total).toBe(40);
  });
  it('a file without its bytes is said to be unread, not to be kept, and the report comes in any case', async () => {
    const old = oldLibrary({
      notes: [oldNote(1, { title: 'A' })],
      files: [
        { id: id(3), kind: 'document', name: 'Syllabus.pdf' },
        { id: id(4), kind: 'document', name: 'Here.pdf', bytes: png(1) },
        { id: id(5), mime: 'image/png' },
      ],
    });
    old.unchanged = () => Promise.reject(new Error('the folder is gone'));
    const r = await run(old);
    expect(r).toMatchObject({ documents: ['Here.pdf'], loose: 0, unchanged: false, files: { added: 1, unread: 2 } });
    expect(lib.settings().broughtIn).toMatchObject({ files: { unread: 2 } });
  });
  it('a reader that dies stops the run, and the files after it are not taken for unreadable', async () => {
    const old = oldLibrary({
      notes: [oldNote(1, { title: 'A' })],
      files: [1, 2, 3].map((n) => ({ id: id(n), mime: 'image/png', bytes: png(n) })),
    });
    const { one } = old;
    old.one = (key) => (key === id(2) ? Promise.reject(new CannotRead('unreadable')) : one(key));
    await expect(run(old)).rejects.toBeInstanceOf(CannotRead);
    old.one = one;
    expect(await run(old)).toMatchObject({ notes: { added: 1 }, files: { unread: 0 } });
    expect(lib.broughtFiles().size).toBe(3);
  });
  it('one record that cannot be kept does not hold up the others', async () => {
    const r = await bring({
      notes: [oldNote(1, { title: 'A', updatedAt: 1e300 }), oldNote(2, { title: 'B' })],
      files: [
        { id: id(3), mime: 'image/png', width: 1e300, bytes: png(1) },
        { id: id(4), mime: 'image/png', bytes: png(2) },
      ],
      tasks: [{ id: 't', text: 'Revise', done: true, doneAt: 1e300 }],
    });
    expect(r).toMatchObject({ notes: { added: 2, failed: 0 }, files: { added: 1, unread: 1 }, tasks: 1 });
  });
  it('a record with strange fields still comes, and only their names are told', async () => {
    const strange = {
      ...oldNote(1, {
        title: 'A',
        body: 'words',
        boxes: 'none',
        tags: null,
        comments: [null],
        createdAt: 'x',
        newThing: 'private words',
      }),
    };
    const r = await bring({
      notes: [strange, { id: 'bare' }],
      files: [{ id: id(3), kind: 'video', bytes: png(1), 'the words of a person': 1 }],
    });
    expect(lib.readNote(id(1)).firstLine).toBe('words');
    expect(r.unknown).toEqual(expect.arrayContaining(['kind video', 'note.newThing', 'video.(another)']));
    const sent = reportText({ ...r, documents: ['A private name.pdf'] });
    for (const word of ['private', 'words', id(1), 'person']) expect(sent).not.toContain(word);
  });
});

describe('the other two sources', () => {
  it('the copy in Drive: words, side notes, picture words, order, ink', async () => {
    const drive = path.join(dir, 'Aven Notes');
    for (const d of ['notes', 'attachments', 'ink']) mkdirSync(path.join(drive, d), { recursive: true });
    const body = `- a ==b==\n\n![|14%](attachments/${id(9)}.png)`;
    writeFileSync(
      path.join(drive, 'notes', 'Rivers--00000000.md'),
      `---\naven: 1\nid: "${id(1)}"\ntitle: "Rivers"\nnotebook: "Geography"\ntags: ["#geo"]\npinned: true\ndeleted: false\npageSize: "wide"\npageStyle: "ruled"\nfontStyle: "serif"\ncreated: "2026-10-01T00:00:00.123Z"\nupdated: "2026-10-02T00:00:00.456Z"\nbodyLength: ${body.length}\n---\n${body}\n\n<!-- AVEN_MULTIMODAL_IMAGE_START id="${id(9)}" -->\n> Brahmaputra\n<!-- AVEN_MULTIMODAL_IMAGE_END -->\n\n<!-- AVEN_CONTAINER_START id="b" title="Side" x="1" y="2" width="3" -->\nA side note\n<!-- AVEN_CONTAINER_END -->\n`,
    );
    writeFileSync(
      path.join(drive, 'notes', 'Cut--00000001.md'),
      `---\nid: "${id(2)}"\ntitle: "Cut"\nbodyLength: 900\n---\nonly a part`,
    );
    writeFileSync(path.join(drive, 'attachments', `${id(9)}.png`), png(4));
    writeFileSync(path.join(drive, 'ink', `${id(1)}.json`), JSON.stringify({ strokes: [stroke] }));
    writeFileSync(
      path.join(drive, 'aven-structure.json'),
      JSON.stringify({
        notebooks: [{ id: 'nb-geo', name: 'Geography' }],
        spaces: { items: [{ id: 's', name: 'Prelims', notebookIds: ['nb-geo'] }] },
      }),
    );
    const old = await openDrive(drive);
    expect(await lookAt(old, 'drive', lib)).toMatchObject({ notes: 2, files: 1, withInk: 1, notebooks: 1 });
    const r = await run(old, { from: 'drive' });
    expect(lib.readNote(id(1))).toMatchObject({
      title: 'Rivers',
      notebookId: 'nb-geo',
      tags: ['geo'],
      createdAt: Date.UTC(2026, 9, 1) + 123,
      updatedAt: Date.UTC(2026, 9, 2) + 456,
      page: { width: 'wide', paper: 'ruled', font: 'serif' },
    });
    expect(nodes(lib.readNote(id(1)).doc, 'callout')).toHaveLength(1);
    expect(lib.list({ query: 'Brahmaputra' }).total).toBe(1);
    expect(r.notes).toMatchObject({ added: 2, checked: 2 });
    expect(r.look).toEqual([{ noteId: id(2), why: 'cut' }]);
    expect(r.unchanged).toBe(true);
    await expect(openDrive(dir)).rejects.toMatchObject({ why: 'none' });
    // Found later, the old folder itself has more, and makes no second note.
    const own = await bring({
      notes: [oldNote(1, { title: 'Rivers', body: `${body}\n\nand more`, updatedAt: Date.UTC(2026, 9, 2) + 456 })],
    });
    expect(own.notes).toMatchObject({ renewed: 1, beside: 0 });
  });
  it('the export file', async () => {
    const file = path.join(dir, 'aven-export.json');
    const data = Buffer.from(png(5)).toString('base64');
    writeFileSync(
      file,
      JSON.stringify({
        format: 1,
        notes: [oldNote(1, { title: 'X', body: `![](attachments/${id(9)}.png)` })],
        notebooks: [],
        tasks: [],
        meta: [{ key: 'savedSearches', value: ['q'] }],
        attachments: [{ id: id(9), mime: 'image/png', bytes: `data:image/png;base64,${data}` }],
      }),
    );
    const r = await run(await openBundle(file), { from: 'file' });
    // A note without an id is not dropped without a word, and is the same one the next time.
    writeFileSync(file, JSON.stringify({ notes: [{ title: 'No id', body: 'words' }] }));
    expect((await run(await openBundle(file), { from: 'file' })).notes.added).toBe(1);
    expect((await run(await openBundle(file), { from: 'file' })).notes).toMatchObject({ added: 0, here: 1 });
    expect(r).toMatchObject({ searches: 1, files: { added: 1, missing: 0 }, notes: { added: 1 } });
    writeFileSync(file, '{"format": 2, "notes": []}');
    await expect(openBundle(file)).rejects.toMatchObject({ why: 'unreadable' });
  });
});

it('a comment never takes a word away', () => {
  const doc = textDoc('one two three\nfour');
  const { doc: marked } = placeComments(doc, [
    { id: 'a', quote: 'two three four' },
    { id: 'b', quote: 'three' },
  ]);
  const words = (d: DocNode) =>
    nodes(d, 'text')
      .map((n) => n.text)
      .join('');
  expect(words(marked)).toBe(words(doc));
  expect(nodes(marked, 'text').find((n) => n.text === 'three')!.marks).toHaveLength(2);
});
