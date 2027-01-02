/* The actions AI apps are given (phase 13b, step 1), called directly on a made-up library: what each gives back and
   what it changes, row by row. A read changes no byte; a change changes only its note; "Undo" brings the note back. */

import { symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KEYWORDS, type Schema } from '../src/main/agent/check';
import { AGENT_OFF } from '../src/shared/agent';
import type { DocNode } from '../src/shared/doc/types';
import { bytes, makeKit, noteRow, p, rows, t, type Kit } from './fixtures/agentKit';
import { gif, pngOf } from './fixtures/pictures';

let kit: Kit;
beforeEach(() => {
  kit = makeKit();
});
afterEach(() => {
  expect(kit.failures).toEqual([]);
  kit.close();
});

const blocksOf = async (note: string) => (await kit.call('read_note', { note })).blocks as { block: string; markdown: string; fixed?: string }[]; // prettier-ignore
const revOf = (note: string) => kit.lib.readNote(note).rev;
const refused = async (work: Promise<unknown>) =>
  work.then(
    () => 'done',
    (e: Error) => e.message,
  );

describe('the list', () => {
  it('has each action of the phase, each with words, a schema and what it may do', () => {
    const names = kit.agent.actions.map((a) => a.name);
    expect(names.sort()).toEqual(
      'add_comment add_picture add_task comment_done delete_note due_tasks edit_note format_text list_notebooks list_tags look_at_picture make_note make_notebook move_note note_history pin_note read_note recent_notes rename_note replace_words restore_note search_notes show_note tag_note tick_task undo_change untag_note'.split(' '), // prettier-ignore
    );
    for (const a of kit.agent.actions) {
      expect(a.words, a.name).toMatch(/Example: \{/);
      expect(a.words, a.name).toMatch(/It (changes|does|adds|takes|removes|moves)|Nothing|no /i);
      expect(a.input.type, a.name).toBe('object');
      if (a.reads) expect(a.destroys, a.name).toBe(false);
    }
  });

  it('every schema uses only keywords that are checked, and every input has a limit', () => {
    const look = (s: Schema, at: string) => {
      for (const key of Object.keys(s)) expect(KEYWORDS, `${at}: ${key}`).toContain(key);
      if (s.type === 'object') expect(s.additionalProperties, at).toBe(false);
      if (s.type === 'string' && !s.enum) expect(s.maxLength, at).toBeGreaterThan(0);
      if (s.type === 'array') expect(s.maxItems, at).toBeGreaterThan(0);
      if (s.type === 'integer') expect(s.maximum, at).toBeGreaterThan(0);
      for (const [name, part] of Object.entries(s.properties ?? {})) look(part, `${at}.${name}`);
      if (s.items) look(s.items, `${at}[]`);
    };
    for (const a of kit.agent.actions) look(a.input, a.name);
  });

  it('when AI apps are off every action answers so, and nothing is changed', async () => {
    kit.agent.turn('here', false);
    const before = rows(kit.lib);
    for (const a of kit.agent.actions) expect(await refused(kit.call(a.name, { note: kit.ids.money })), a.name).toBe(AGENT_OFF); // prettier-ignore
    kit.agent.turn('here', true);
    expect(await refused(kit.call('list_tags', {}, 'Gemini', 'online'))).toBe(AGENT_OFF);
    expect(rows(kit.lib)).toEqual(before);
  });

  it('takes no input it does not name, nothing too big, and no name over 40 signs', async () => {
    const before = rows(kit.lib);
    expect(await refused(kit.call('search_notes', { sql: 'x' }))).toMatch(/no input "sql"/);
    expect(await refused(kit.call('search_notes', { words: 'a'.repeat(501) }))).toMatch(/too long/);
    expect(await refused(kit.call('make_note', { markdown: 'a'.repeat(100_001) }))).toMatch(/too long/);
    expect(await refused(kit.call('make_note', { tags: Array.from({ length: 21 }, () => 'x') }))).toMatch(/at most 20/);
    expect(await refused(kit.call('read_note', {}))).toMatch(/"note" is missing/);
    expect(await refused(kit.call('list_tags', {}, 'x'.repeat(41)))).toMatch(/1 to 40/);
    expect(await refused(kit.call('list_tags', {}, ' \n '))).toMatch(/1 to 40/);
    expect(await refused(kit.call('delete_all'))).toBe('There is no such action.');
    expect(rows(kit.lib)).toEqual(before);
    await kit.call('list_tags', {}, 'x'.repeat(40));
    expect(kit.agent.state().apps.map((a) => a.name)).toContain('x'.repeat(40));
  });
});

describe('reading', () => {
  it('changes no byte of the library, whatever is read', async () => {
    const lib = path.join(kit.dir, 'Library');
    const note = kit.ids.money;
    const reads: [string, unknown][] = [
      ['search_notes', { words: 'Money' }],
      ['search_notes', { words: 'राष्ट्रपति' }],
      ['search_notes', { notebook: 'Polity', tag: 'revise', changed: 'week' }],
      ['read_note', { note }],
      ['read_note', { note: kit.ids.hindi }],
      ['look_at_picture', { note, picture: kit.ids.picture }],
      ['list_notebooks', {}],
      ['list_tags', {}],
      ['recent_notes', { limit: 5 }],
      ['due_tasks', {}],
      ['note_history', { note }],
      // There is no window here: it says so.
      ['show_note', { note }],
    ];
    const before = bytes(lib);
    const held = rows(kit.lib);
    for (const [name, input] of reads) {
      await (name === 'show_note' ? refused(kit.call(name, input)) : kit.call(name, input));
      expect(bytes(lib), name).toEqual(before);
    }
    expect(rows(kit.lib)).toEqual(held);
  });

  it('reads a note whole: every block, its comments, tasks and pictures, and no path', async () => {
    const note = await kit.call('read_note', { note: kit.ids.money });
    expect(note).toMatchObject({ title: 'Money Bill', notebook: 'Polity', tags: ['polity', 'revise'], rev: 1 });
    const blocks = note.blocks as { block: string; markdown: string; fixed?: string }[];
    expect(blocks.map((b) => b.block)).toEqual(['h1', 'p1', 'p2', 'tab', 'q1', 'dr', 'p4', 'p5', '~9', 'p8']);
    expect(blocks[1]!.markdown).toBe('A Money Bill starts in the **Lok Sabha** only.');
    expect(blocks[2]!.markdown).toContain('<span data-comment="c-money"><mark data-color="green">fourteen days</mark></span>'); // prettier-ignore
    expect(blocks[2]!.markdown).toContain('<u data-color="red">see</u><span style="color:blue" data-size="20"> below</span>'); // prettier-ignore
    expect(blocks[4]!.markdown).toContain('<summary>Who certifies it?</summary>');
    expect(blocks[5]).toMatchObject({ markdown: '[A drawing]', fixed: expect.stringContaining('a drawing') });
    expect(blocks[6]!.markdown).toContain('data-length="12:03"');
    expect(blocks[6]!.fixed).toContain('recording');
    expect(note.comments).toEqual([
      { comment: 'c-money', on: 'fourteen days', text: 'Check the article.', done: false },
    ]);
    expect(note.tasks).toEqual([{ task: kit.ids.task, text: 'Revise Article 110', due: '2026-12-31', done: false }]);
    expect(note.pictures).toEqual([{ picture: kit.ids.picture, caption: 'the two arms', width: 40, height: 30 }]);
    expect(JSON.stringify(note)).not.toContain(kit.dir);
  });

  it('gives a long note in parts that hold every letter, in order', async () => {
    const lines = Array.from({ length: 900 }, (_, i) => `Line ${i} संविधान का भाग `.repeat(4));
    const long = `क्षत्रिय ${'शब्द '.repeat(12_000)}`;
    const content = [...lines.map((l, i) => p(`l${i}`, t(l))), p('big', t(long))];
    const id = kit.lib.createNote({ title: 'Long', doc: { type: 'doc', content } }).id;
    let from: string | undefined = '0';
    let all = '';
    let parts = 0;
    while (from !== undefined) {
      const got: Record<string, unknown> = await kit.call('read_note', { note: id, from });
      const blocks = got.blocks as { markdown: string }[];
      expect(blocks.reduce((n, b) => n + b.markdown.length, 0)).toBeLessThanOrEqual(40_000);
      for (const b of blocks) all += b.markdown.replace(/\s+/g, '');
      from = got.next as string | undefined;
      parts += 1;
    }
    expect(parts).toBeGreaterThan(3);
    expect(all).toBe([...lines, long].join('').replace(/\s+/g, ''));
  });

  it('finds Hindi words with a few words around them', async () => {
    const found = await kit.call('search_notes', { words: 'राष्ट्रपति' });
    expect(found.total).toBe(1);
    expect((found.notes as { around: string }[])[0]!.around).toContain('राष्ट्रपति होगा');
  });
});

/** One change on the note `money`, then its "Undo": what changed, and that it is back to the byte. */
async function changeAndBack(name: string, input: Record<string, unknown>, expectTables: string[]) {
  const note = kit.ids.money;
  const row = noteRow(kit.lib, note);
  const was = JSON.stringify(kit.lib.readNote(note).doc);
  const before = rows(kit.lib);
  const result = await kit.call(name, input);
  const after = rows(kit.lib);
  const came = after.filter((r) => !before.includes(r));
  const went = before.filter((r) => !after.includes(r));
  // The search index is made again from the note, and History may hold this text already (after an "Undo").
  const tables = new Set(
    [...came, ...went].map((r) => r.split(' ')[0]).filter((x) => x !== 'find' && x !== 'versions'),
  );
  expect([...tables].sort(), `${name} changes`).toEqual(expectTables.filter((x) => x !== 'find' && x !== 'versions').sort()); // prettier-ignore
  // Only the one note.
  for (const r of [...came, ...went]) if (r.startsWith('notes ')) expect(r).toContain(note);
  const history = kit.lib.versions(note).filter((v) => v.why === 'before Claude changed it');
  const texts = history.map((v) => JSON.stringify(kit.lib.readVersion(note, v.at)));
  expect(texts, `${name} keeps History`).toContain(was);
  const listed = kit.agent.log(0).changes[0]!;
  expect(listed).toMatchObject({ app: 'Claude', noteId: note, undone: false });
  const undone = await kit.agent.undo(result.change as string);
  expect(undone, `${name}: undo`).toEqual({ ok: true });
  expect(noteRow(kit.lib, note), `${name}: back`).toEqual(row);
  expect(kit.agent.log(0).changes[0]).toMatchObject({ undone: true });
  // All that was there is there as it was.
  const now = rows(kit.lib);
  const lost = before.filter((r) => !now.includes(r) && !/^(notes|outbox|find|ai_changes) /.test(r));
  expect(lost, `${name}: rows as they were`).toEqual([]);
  return result;
}

const TEXT = ['ai_changes', 'find', 'notes', 'outbox', 'versions'];

describe('changing, and taking back', () => {
  const note = () => kit.ids.money;

  it('edit_note: a block anew, one before, one after, one taken out', async () => {
    await changeAndBack('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'replace', block: 'p1', markdown: 'A Money Bill starts in the **Lok Sabha** alone.' }] }, TEXT); // prettier-ignore
    await changeAndBack('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'before', block: 'h1', markdown: 'First.' }, { do: 'after', block: 'p8', markdown: '- [ ] read it' }, { do: 'remove', block: '~9' }] }, TEXT); // prettier-ignore
    const made = await kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'replace', block: 'p1', markdown: 'One **bold** line.\n\nAnd another.' }] }); // prettier-ignore
    const doc = kit.lib.readNote(note()).doc;
    // The block written anew keeps its id; the new one has its own.
    expect(doc.content[1]).toMatchObject({ type: 'paragraph', attrs: { bid: 'p1' } });
    expect(doc.content[2]!.attrs!.bid).not.toBe('p1');
    expect(made.blocks).toHaveLength(2);
    // Written anew as another kind of block, it keeps its id too, so that links to it lead there still.
    await kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'replace', block: 'h1', markdown: 'Article 110, plain' }] }); // prettier-ignore
    expect(kit.lib.readNote(note()).doc.content[0]).toMatchObject({ type: 'paragraph', attrs: { bid: 'h1' } });
  });

  it('keeps what a block written anew holds, and refuses a block Markdown cannot hold', async () => {
    const block = async (name: string) => (await blocksOf(note())).find((b) => b.block === name)!.markdown;
    // As read, written back unchanged but for one word: every mark stays.
    const p2 = (await block('p2')).replace('return it', 'send it back');
    await kit.call('edit_note', {
      note: note(),
      rev: revOf(note()),
      edits: [{ do: 'replace', block: 'p2', markdown: p2 }],
    });
    expect(kit.lib.readNote(note()).doc.content[2]!.content!.map((n) => (n.marks?.map((m) => m.type) ?? []).sort())).toEqual([[], ['comment', 'highlight'], [], ['underline'], ['textStyle'], []]); // prettier-ignore
    for (const [name, lost] of [
      ['dr', 'a drawing'],
      ['p4', 'a recording'],
      ['p8', 'pen marks'],
    ]) {
      const why = await refused(kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'replace', block: name, markdown: 'x' }] })); // prettier-ignore
      expect(why, name).toContain(lost);
      expect(why, name).toContain('replace_words');
    }
    // Words written over must not lose the comment, or the picture.
    for (const [name, markdown] of [
      ['p2', 'No comment here.'],
      ['p5', 'A map: none'],
    ]) {
      expect(await refused(kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'replace', block: name, markdown }] })), name).toMatch(/must keep every picture/); // prettier-ignore
    }
    expect(await refused(kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'after', block: 'p1', markdown: '<script>alert(1)</script>' }] }))).toMatch(/no <script>/); // prettier-ignore
    expect(await refused(kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'after', block: 'p1', markdown: '<div>x</div>' }] }))).toMatch(/not an HTML <div>/); // prettier-ignore
    expect(await refused(kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'after', block: 'p1', markdown: '![x](aven-picture:0123456789abcdef0123456789abcdef)' }] }))).toMatch(/add_picture/); // prettier-ignore
    expect(
      await refused(
        kit.call('edit_note', {
          note: note(),
          rev: revOf(note()),
          edits: [{ do: 'after', block: 'nope', markdown: 'x' }],
        }),
      ),
    ).toMatch(/no block/);
  });

  it('a change against an old rev is refused: the app has to read the note again', async () => {
    const rev = revOf(note());
    kit.lib.saveNote(note(), { title: 'Money Bills' }, rev);
    const before = rows(kit.lib);
    for (const [name, input] of [
      ['edit_note', { edits: [{ do: 'remove', block: 'p1' }] }],
      ['replace_words', { block: 'p1', words: 'only', with: 'alone' }],
      ['format_text', { block: 'p1', words: 'only', format: 'italic' }],
      ['add_comment', { block: 'p1', words: 'only', text: 'x' }],
      ['rename_note', { title: 'x' }],
      ['add_picture', { url: 'https://example.org/a.png' }],
    ] as const)
      expect(await refused(kit.call(name, { note: note(), rev, ...input })), name).toMatch(/Read the note again/);
    expect(rows(kit.lib)).toEqual(before);
    expect(kit.fetched).toEqual([]);
  });

  it('replace_words: in place, every mark around kept', async () => {
    await changeAndBack('replace_words', { note: note(), rev: revOf(note()), block: 'p1', words: 'Lok Sabha', with: 'Rajya Sabha' }, TEXT); // prettier-ignore
    await kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p2', words: 'fourteen days', with: 'fifteen days' }); // prettier-ignore
    const words = kit.lib.readNote(note()).doc.content[2]!.content![1]!;
    expect(words.text).toBe('fifteen days');
    expect(words.marks!.map((m) => m.type)).toEqual(['highlight', 'comment']);
    expect(await refused(kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p1', words: 'the', with: 'a' }))).toBe('done'); // prettier-ignore
    expect(await refused(kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p2', words: 'fifteen days', with: '' }))).toMatch(/comment/); // prettier-ignore
    expect(await refused(kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p1', words: 'starts in a Lok', with: 'x' }))).toMatch(/more than one way/); // prettier-ignore
    expect(await refused(kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'tab', words: 'Lok Sabha', with: 'Lok\nSabha' }))).toMatch(/one line/); // prettier-ignore
    expect(await refused(kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p2', words: 'zebra', with: 'x' }))).toMatch(/not in this block/); // prettier-ignore
  });

  it('a Hindi letter is never cut in two', async () => {
    const id = kit.ids.hindi;
    expect(await refused(kit.call('replace_words', { note: id, rev: revOf(id), block: 'hn', words: 'राष्ट', with: 'x' }))).toMatch(/not in this block/); // prettier-ignore
    await kit.call('replace_words', { note: id, rev: revOf(id), block: 'hn', words: 'राष्ट्रपति', with: 'प्रधानमंत्री' });
    expect(kit.lib.readNote(id).doc.content[0]!.content![0]!.text).toBe('अनुच्छेद 52: भारत का एक प्रधानमंत्री होगा');
  });

  it('format_text: each kind, on the words asked, the others as they were', async () => {
    for (const format of ['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript'] as const)
      await changeAndBack(
        'format_text',
        { note: note(), rev: revOf(note()), block: 'p1', words: 'starts', format },
        TEXT,
      );
    await changeAndBack('format_text', { note: note(), rev: revOf(note()), block: 'p1', words: 'starts', format: 'highlight', colour: 'pink' }, TEXT); // prettier-ignore
    await changeAndBack('format_text', { note: note(), rev: revOf(note()), block: 'p1', words: 'starts', format: 'code' }, TEXT); // prettier-ignore
    await changeAndBack('format_text', { note: note(), rev: revOf(note()), block: 'p1', words: 'starts', format: 'link', link: 'https://example.org' }, TEXT); // prettier-ignore
    await changeAndBack('format_text', { note: note(), rev: revOf(note()), block: 'p1', words: 'Lok Sabha', format: 'bold', off: true }, TEXT); // prettier-ignore
    // Code cannot go with bold: the bold would be lost.
    expect(await refused(kit.call('format_text', { note: note(), rev: revOf(note()), block: 'p1', words: 'Lok', format: 'code' }))).toMatch(/cannot go together/); // prettier-ignore
    expect(await refused(kit.call('format_text', { note: note(), rev: revOf(note()), block: 'p1', words: 'starts', format: 'link', link: 'javascript:x' }))).toMatch(/https/); // prettier-ignore
    expect(await refused(kit.call('format_text', { note: note(), rev: revOf(note()), block: 'tab', words: 'a', format: 'bold' }))).toMatch(/nth|not in/); // prettier-ignore
  });

  it('add_comment begins with the app’s name; comment_done, and both taken back', async () => {
    await changeAndBack('add_comment', { note: note(), rev: revOf(note()), block: 'p1', words: 'only', text: 'Check Article 109.' }, [...TEXT, 'comments']); // prettier-ignore
    const added = await kit.call('add_comment', { note: note(), rev: revOf(note()), block: 'p1', words: 'only', text: 'Really?' }); // prettier-ignore
    expect(kit.lib.comments(note()).map((c) => c.text)).toContain('Claude: Really?');
    await kit.call('comment_done', { comment: added.comment });
    expect(kit.lib.comments(note()).find((c) => c.id === added.comment)!.doneAt).not.toBeNull();
    const done = kit.agent.log(0).changes[0]!;
    expect(await kit.agent.undo(done.id)).toEqual({ ok: true });
    expect(kit.lib.comments(note()).find((c) => c.id === added.comment)!.doneAt).toBeNull();
  });

  it('a comment the owner changed since stays when the change is taken back', async () => {
    const added = await kit.call('add_comment', { note: note(), rev: revOf(note()), block: 'p1', words: 'only', text: 'x' }); // prettier-ignore
    kit.lib.saveComment(note(), { id: added.comment as string, text: 'Claude: x, and my own words' });
    await kit.agent.undo(added.change as string);
    expect(kit.lib.comments(note()).map((c) => c.text)).toContain('Claude: x, and my own words');
  });

  it('add_picture from the web, from bytes and from a file; the file stays when taken back', async () => {
    const rev = () => revOf(note());
    await changeAndBack('add_picture', { note: note(), rev: rev(), url: 'https://example.org/map.png', caption: 'A map' }, [...TEXT, 'files', 'note_files']); // prettier-ignore
    await changeAndBack('add_picture', { note: note(), rev: rev(), after: 'p1', data: Buffer.from(gif(10, 10)).toString('base64') }, [...TEXT, 'files', 'note_files']); // prettier-ignore
    const file = path.join(kit.folders[0]!, 'slide.png');
    writeFileSync(file, pngOf(5, 5, 3));
    await changeAndBack('add_picture', { note: note(), rev: rev(), file }, [...TEXT, 'files', 'note_files']);
    expect(kit.fetched).toEqual(['https://example.org/map.png']);
    expect((kit.lib.db.prepare('SELECT count(*) AS n FROM files').get() as { n: number }).n).toBeGreaterThanOrEqual(5);
    expect(await refused(kit.call('add_picture', { note: note(), rev: rev(), data: Buffer.from('<html>').toString('base64') }))).toMatch(/no picture/); // prettier-ignore
    expect(await refused(kit.call('add_picture', { note: note(), rev: rev() }))).toMatch(/exactly one/);
    const spoiled = `${Buffer.from(pngOf(5, 5)).toString('base64').slice(0, 40)} \n!!`;
    expect(await refused(kit.call('add_picture', { note: note(), rev: rev(), data: spoiled }))).toMatch(/base64/);
  });

  it('takes a picture only from the owner’s folders, by no path that leads elsewhere', async () => {
    const outside = path.join(kit.dir, 'secret.png');
    writeFileSync(outside, pngOf(5, 5));
    const inside = kit.folders[1]!;
    symlinkSync(kit.dir, path.join(inside, 'out'), 'junction');
    if (process.platform !== 'win32') symlinkSync(outside, path.join(inside, 'link.png'));
    const before = rows(kit.lib);
    for (const file of [
      outside,
      `${inside}/../secret.png`,
      path.join(inside, 'out', 'secret.png'),
      ...(process.platform === 'win32' ? [] : [path.join(inside, 'link.png')]),
      'secret.png',
      '//server/share/a.png',
      '\\\\server\\share\\a.png',
      path.join(inside, 'none.png'),
      inside,
    ]) {
      const why = await refused(kit.call('add_picture', { note: note(), rev: revOf(note()), file }));
      expect(why, file).toMatch(/cannot be read/);
      expect(why).not.toContain(kit.dir);
    }
    expect(rows(kit.lib)).toEqual(before);
  });

  it('rename, move, tag, untag, pin, delete and restore, each taken back', async () => {
    await changeAndBack('rename_note', { note: note(), rev: revOf(note()), title: 'Money Bills' }, TEXT);
    await changeAndBack('move_note', { note: note(), notebook: 'भूगोल' }, ['ai_changes', 'notes', 'outbox', 'versions']);
    await changeAndBack('tag_note', { note: note(), tag: 'polity/parliament' }, ['ai_changes', 'find', 'note_tags', 'outbox', 'tags', 'versions']); // prettier-ignore
    await changeAndBack('untag_note', { note: note(), tag: 'revise' }, ['ai_changes', 'find', 'note_tags', 'outbox', 'versions']); // prettier-ignore
    await changeAndBack('pin_note', { note: note() }, ['ai_changes', 'notes', 'outbox', 'versions']);
    await changeAndBack('delete_note', { note: note() }, ['ai_changes', 'notes', 'outbox', 'versions']);
    await kit.call('delete_note', { note: note() });
    expect(await refused(kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p1', words: 'only', with: 'alone' }))).toMatch(/trash/); // prettier-ignore
    await changeAndBack('restore_note', { note: note() }, ['ai_changes', 'notes', 'outbox', 'versions']);
    expect(kit.lib.readNote(note()).trashedAt).not.toBeNull();
  });

  it('make_note, make_notebook, add_task and tick_task, each taken back', async () => {
    const made = await kit.call('make_note', { title: 'New', notebook: 'Polity', tags: ['polity'], markdown: '## One\n\n- two\n\n<details><summary>Q</summary>\n\nA\n\n</details>' }); // prettier-ignore
    const id = made.note as string;
    expect(kit.lib.readNote(id).doc.content.map((n) => n.type)).toEqual(['heading', 'bulletList', 'details']);
    expect(kit.lib.readNote(id).tags).toEqual(['polity']);
    await kit.agent.undo(made.change as string);
    expect(kit.lib.readNote(id).trashedAt).not.toBeNull();
    const book = await kit.call('make_notebook', { name: 'Economy' });
    expect(await refused(kit.call('make_notebook', { name: 'economy' }))).toMatch(/already/);
    await kit.agent.undo(book.change as string);
    expect(kit.lib.notebooks().map((b) => b.name)).not.toContain('Economy');
    const task = await kit.call('add_task', { text: 'Read', day: '2026-12-30', note: kit.ids.money });
    await kit.call('tick_task', { task: task.task });
    const tick = kit.agent.log(0).changes[0]!;
    await kit.agent.undo(tick.id);
    expect(kit.lib.tasks().find((x) => x.id === task.task)!.doneAt).toBeNull();
    await kit.agent.undo(task.change as string);
    expect(kit.lib.tasks().map((x) => x.id)).not.toContain(task.task);
    expect(await refused(kit.call('add_task', { text: 'x', day: '2027-02-29' }))).toMatch(/no day/);
  });

  it('undo_change takes back only the app’s own changes, and its undo can be undone by the owner', async () => {
    const changed = await kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p1', words: 'only', with: 'alone' }); // prettier-ignore
    expect(await refused(kit.call('undo_change', { change: changed.change }, 'Gemini'))).toMatch(/only its own/);
    const before = noteRow(kit.lib, note());
    const back = await kit.call('undo_change', { change: changed.change });
    expect(kit.lib.readNote(note()).doc.content[1]!.content!.at(-1)!.text).toBe(' only.');
    expect(await refused(kit.call('undo_change', { change: changed.change }))).toMatch(/already/);
    expect(await kit.agent.undo(back.change as string)).toEqual({ ok: true });
    expect(noteRow(kit.lib, note())).toEqual(before);
  });

  it('undoing a change in a note changed since keeps what was written after', async () => {
    const changed = await kit.call('edit_note', { note: note(), rev: revOf(note()), edits: [{ do: 'replace', block: 'p1', markdown: 'By the app.' }, { do: 'after', block: 'h1', markdown: 'Put in.' }, { do: 'remove', block: '~9' }] }); // prettier-ignore
    const now = kit.lib.readNote(note());
    const content = [...now.doc.content, p('own', t('The owner’s own words.'))];
    kit.lib.saveNote(note(), { doc: { ...now.doc, content } }, now.rev);
    expect(await kit.agent.undo(changed.change as string)).toEqual({ ok: true });
    const after = kit.lib.readNote(note()).doc.content;
    expect(after.map((n) => n.attrs?.bid ?? n.type)).toEqual(['h1', 'p1', 'p2', 'tab', 'q1', 'dr', 'p4', 'p5', 'bulletList', 'p8', 'own']); // prettier-ignore
    // And the note as it was before the undo is in History.
    expect(kit.lib.versions(note()).some((v) => v.why === 'before an AI change was taken back')).toBe(true);
    // Changed by the owner in the very block: that block stays, and it is said.
    const again = await kit.call('replace_words', { note: note(), rev: revOf(note()), block: 'p1', words: 'only', with: 'alone' }); // prettier-ignore
    const then = kit.lib.readNote(note());
    const owns = then.doc.content.map((n) => (n.attrs?.bid === 'p1' ? p('p1', t('The owner wrote over it.')) : n));
    kit.lib.saveNote(note(), { doc: { ...then.doc, content: owns } }, then.rev);
    expect((await kit.agent.undo(again.change as string)).said).toMatch(/changed since/);
    expect(kit.lib.readNote(note()).doc.content[1]!.content![0]!.text).toBe('The owner wrote over it.');
  });

  it('two changes of one millisecond keep each their History', async () => {
    kit.close();
    kit = makeKit(() => Date.parse('2026-12-27T10:00:00'));
    const id = kit.ids.money;
    for (const [words, next] of [
      ['only', 'alone'],
      ['alone', 'solely'],
      ['solely', 'just'],
    ])
      await kit.call('replace_words', { note: id, rev: revOf(id), block: 'p1', words, with: next });
    const kept = kit.lib.versions(id).filter((v) => v.why === 'before Claude changed it');
    const said = kept.map((v) => kit.lib.readVersion(id, v.at).content[1]!.content!.at(-1)!.text);
    expect(said).toEqual([' solely.', ' alone.', ' only.']);
  });
});

describe('the brake', () => {
  it('stops an app that puts more than 20 notes into the trash, until the owner lets it go on', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => kit.lib.createNote({ title: `n${i}` }).id);
    for (const id of ids.slice(0, 20)) await kit.call('delete_note', { note: id });
    expect(await refused(kit.call('delete_note', { note: ids[20]! }))).toMatch(/stopped/);
    expect(await refused(kit.call('list_tags'))).toMatch(/stopped/);
    // Another app on this computer is stopped with it: a name proves nothing there.
    expect(await refused(kit.call('list_tags', {}, 'Gemini'))).toMatch(/stopped/);
    const app = kit.agent.state().apps.find((a) => a.name === 'Claude')!;
    expect(app.stopped).toBe(true);
    kit.agent.letOn(app.id);
    await kit.call('delete_note', { note: ids[20]! });
    expect(kit.lib.readNote(ids[20]!).trashedAt).not.toBeNull();
  });

  it('stops an app that changes more than 100 notes; new notes are not changes', async () => {
    for (let i = 0; i < 120; i += 1) await kit.call('make_note', { title: `made ${i}` });
    const ids = Array.from({ length: 101 }, (_, i) => kit.lib.createNote({ title: `n${i}` }).id);
    for (const id of ids.slice(0, 100)) await kit.call('pin_note', { note: id });
    await kit.call('pin_note', { note: ids[0]!, on: false }); // one it changed already
    expect(await refused(kit.call('pin_note', { note: ids[100]! }))).toMatch(/stopped/);
    expect(kit.lib.readNote(ids[100]!).pinnedAt).toBeNull();
  });
});

describe('a link to a heading of a note that was never opened here', () => {
  // As notes from the old Aven are kept: their headings have no ids yet, and are known by their words.
  const h = (text: string): DocNode => ({ type: 'heading', attrs: { level: 2 }, content: [t(text)] });
  const twice = () =>
    kit.lib.createNote({ title: 'Twice', doc: { type: 'doc', content: [h('Powers'), p(null, t('of one')), h('Powers'), p(null, t('of the other'))] } }).id; // prettier-ignore
  const names = (note: string, ids: string[]) => kit.lib.headingNames(ids.map((id) => [note, id]));
  const headingsOfNote = async (note: string) => {
    const { blocks } = (await kit.call('read_note', { note })) as { blocks: { block: string }[] };
    return [blocks[0]!.block, blocks[2]!.block];
  };

  it('never leads to another that says the same, when an app takes the first out', async () => {
    const note = twice();
    const [one, other] = await headingsOfNote(note);
    const { change } = await kit.call('edit_note', { note, rev: 1, edits: [{ do: 'remove', block: one }] });
    expect(names(note, [one!, other!])).toEqual([null, 'Powers']);
    await kit.call('undo_change', { change });
    expect(names(note, [one!, other!])).toEqual(['Powers', 'Powers']);
  });
  it('and follows its heading when an app changes its words', async () => {
    const note = twice();
    const [one, other] = await headingsOfNote(note);
    await kit.call('replace_words', { note, rev: 1, block: one, words: 'Powers', with: 'Duties' });
    expect(names(note, [one!, other!])).toEqual(['Duties', 'Powers']);
    // One that says the same put above it is another.
    await kit.call('edit_note', { note, rev: 2, edits: [{ do: 'before', block: one, markdown: '## Duties' }] });
    const { doc } = kit.lib.readNote(note);
    expect(doc.content.map((b) => b.attrs?.bid).indexOf(one)).toBe(1);
  });
});
