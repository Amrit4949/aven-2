/* What becomes of a note when its old pen marks are placed. The page itself is played here; the real one is
   tried in test/app/old-ink.mjs. */
import { describe, expect, it } from 'vitest';
import { placeInk, type InkRun } from '../src/main/old/ink';
import type { PageOfOld } from '../src/main/old/oldPage';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import type { OldPageJob, Placed } from '../src/shared/ink/oldPage';
import { sumOfInk } from '../src/shared/old';
import { id, oldNote, png } from './fixtures/old';
import { bring, everything, legacy, lib, nodes, stroke } from './fixtures/oldRun';

const inkOf = (n: number, more = {}) => ({
  id: `ink:${id(n)}`,
  kind: 'pageInk',
  noteId: id(n),
  version: 1,
  width: 760,
  height: 1000,
  strokes: [stroke, stroke],
  points: 4,
  ...more,
});
/** Underlines the first piece of text, as a sure placing would. */
const underlined = (doc: NoteDoc): NoteDoc => {
  let done = false;
  const visit = (n: DocNode): DocNode => {
    if (n.type === 'text' && !done) {
      done = true;
      return { ...n, marks: [...(n.marks ?? []), { type: 'underline', attrs: { color: 'blue' } }] };
    }
    return n.content ? { ...n, content: n.content.map(visit) } : n;
  };
  return visit(doc) as NoteDoc;
};
const said: Omit<Placed, 'doc' | 'sure'> = {
  age: 'classic',
  exact: true,
  score: 0.9,
  lead: 0.3,
  gain: 5,
  placed: 2,
  smart: 2,
  from: 0,
  to: 0,
  formatted: 2,
  drawn: 0,
  unplaced: 0,
  missing: 0,
  unsized: 0,
  strokes: 2,
};
type Play = (job: OldPageJob) => { sure: boolean; doc?: NoteDoc; unplaced?: number } | Promise<never>;
let jobs: OldPageJob[] = [];
let opened = 0;
let copies: string[] = [];
const played = (play: Play): PageOfOld => ({
  place: async (job) => {
    jobs.push(job);
    const { sure, doc, unplaced = 0 } = await play(job);
    return { ...said, sure, unplaced, doc: sure ? (doc ?? underlined(job.doc)) : null };
  },
  pictures: async (all) => [{ bytes: png(all ? 7 : 8), width: 760, height: 1400 }],
  close: () => undefined,
});
const sure: Play = () => ({ sure: true });
const unsure: Play = () => ({ sure: false });
const place = (play: Play = sure, more: Partial<InkRun> = {}) => {
  jobs = [];
  opened = 0;
  copies = [];
  // The copy itself is tried in safety.test.ts. Here so many would only keep the disk busy.
  lib.copyBefore = (what) => Promise.resolve(copies.push(what)).then(() => '');
  return placeInk({
    library: lib,
    open: () => {
      opened += 1;
      return Promise.resolve(played(play));
    },
    again: false,
    stop: () => false,
    tell: () => undefined,
    ...more,
  });
};
const note = (n = 1) => lib.readNote(id(n));
const lines = (n = 1) => nodes(note(n).doc, 'text').filter((t) => t.marks?.some((m) => m.type === 'underline')).length;
const answers = (n = 1) => nodes(note(n).doc, 'details');
const write = (n: number, text: string) => {
  const now = note(n);
  const more: DocNode = { type: 'paragraph', content: [{ type: 'text', text }] };
  return lib.saveNote(id(n), { doc: { ...now.doc, content: [...now.doc.content, more] } }, now.rev);
};
const one = {
  notes: [oldNote(1, { title: 'Bodies', body: 'The Finance Commission\n\nArticle 280' })],
  files: [inkOf(1)],
};

describe('old pen marks', () => {
  it('stand on their words; the time stays, the note before is in History, the strokes are as they were', async () => {
    await bring(one);
    const was = note();
    const record = legacy('pageInk', id(1));
    expect(await place()).toEqual({ done: 1, failed: 0, stopped: false });
    expect(copies).toEqual(['pen-marks']);
    const now = note();
    expect(lines()).toBe(1);
    expect([now.updatedAt, now.rev]).toEqual([was.updatedAt, was.rev + 1]);
    expect(legacy('pageInk', id(1))).toEqual(record);
    const [version] = lib.versions(id(1));
    expect(version!.why).toBe('before the old pen marks');
    expect(lib.readVersion(id(1), version!.at)).toEqual(was.doc);
    expect(sumOfInk(lib.oldInk())).toEqual({ notes: 1, lines: 2, kept: 0, shown: [], unread: 0 });
    expect(lib.db.prepare("SELECT 1 FROM outbox WHERE kind = 'note' AND id = ?").get(id(1))).toBeTruthy();
    expect(jobs[0]).toMatchObject({ title: 'Bodies', width: 760, a4: false, font: null, size: null });
  });
  it('are placed once, and nothing comes twice', async () => {
    await bring(one);
    await place();
    const all = everything();
    expect(await place()).toEqual({ done: 0, failed: 0, stopped: false });
    expect([opened, copies]).toEqual([0, []]);
    const again = await bring(one);
    expect(again.notes).toMatchObject({ added: 0, renewed: 0, beside: 0, here: 1 });
    await place();
    expect(everything()).toBe(all);
  });
  it('that are not sure are shown as pictures, and the words stay as they are', async () => {
    await bring(one);
    const was = note();
    await place(unsure);
    expect(lines()).toBe(0);
    expect(note().doc.content.slice(0, -1)).toEqual(was.doc.content);
    expect(answers()).toHaveLength(1);
    expect(nodes(answers()[0]!, 'picture')).toHaveLength(1);
    expect(lib.missingFiles()).toEqual([]);
    expect(sumOfInk(lib.oldInk())).toMatchObject({ notes: 1, lines: 0, shown: [id(1)] });
    // A better way of placing, one day: the pictures go, the marks come.
    await place(sure, { again: true });
    expect(answers()).toHaveLength(0);
    expect(lines()).toBe(1);
    expect(sumOfInk(lib.oldInk()).shown).toEqual([]);
  });
  it('on a note changed here give it pictures only, once', async () => {
    await bring(one);
    write(1, 'Mine');
    const mine = note();
    await place(sure);
    expect(lines()).toBe(0);
    expect(note().doc.content.slice(0, -1)).toEqual(mine.doc.content);
    expect(answers()).toHaveLength(1);
    // The page is laid out with the words the pen was used on.
    expect(JSON.stringify(jobs[0]!.doc)).not.toContain('Mine');
    // Someone who takes them out has the last word.
    lib.saveNote(id(1), { doc: mine.doc }, note().rev);
    const all = everything();
    await place(sure, { again: true });
    expect(everything()).toBe(all);
  });
  it('placed and then written in are left alone', async () => {
    await bring(one);
    await place();
    write(1, 'More');
    const all = everything();
    expect((await place(sure, { again: true })).done).toBe(0);
    expect(everything()).toBe(all);
  });
  it('placed again give the same note, and write nothing', async () => {
    await bring(one);
    await place();
    const { rev, doc } = note();
    await place(sure, { again: true });
    expect(jobs).toHaveLength(1);
    expect(nodes(jobs[0]!.doc, 'text').some((t) => t.marks?.length)).toBe(false);
    expect(note()).toMatchObject({ rev, doc });
    expect(lib.versions(id(1))).toHaveLength(1);
  });
  it('are placed anew when the old note was written in since', async () => {
    await bring(one);
    await place();
    const later = {
      notes: [
        oldNote(1, { title: 'Bodies', body: 'The Finance Commission of 2017', updatedAt: Date.UTC(2026, 10, 1) }),
      ],
      files: [inkOf(1, { strokes: [stroke, stroke, stroke] })],
    };
    expect((await bring(later)).notes.renewed).toBe(1);
    expect(lines()).toBe(0);
    await place();
    expect(lines()).toBe(1);
    expect(JSON.stringify(note().doc)).toContain('of 2017');
    // And once more from the newer words, not from the first ones.
    await place(sure, { again: true });
    expect(JSON.stringify(note().doc)).toContain('of 2017');
    expect(legacy('pageInk', id(1))).toHaveLength(2);
  });
  it('drawn on since, with the same words, are placed from the note without marks', async () => {
    await bring(one);
    await place();
    await bring({ ...one, files: [inkOf(1, { strokes: [stroke, stroke, stroke] })] });
    expect(lib.waitingInk(false)).toEqual([id(1)]);
    await place();
    expect(jobs[0]!.strokes).toHaveLength(3);
    expect(nodes(jobs[0]!.doc, 'text').some((t) => t.marks?.length)).toBe(false);
  });
  it('do not lose a picture that came later', async () => {
    const lost = { id: id(50), mime: 'image/png', width: 400, height: 300 };
    const notes = [oldNote(1, { body: `Words\n\n![|50%](attachments/${id(50)}.png)` })];
    await bring({ notes, files: [lost, inkOf(1)] });
    await place();
    expect(jobs[0]!.sizes).toEqual({ [id(50)]: { width: 400, height: 300 } });
    await bring({ notes, files: [{ ...lost, bytes: png(3) }, inkOf(1)] });
    const file = nodes(note().doc, 'picture')[0]!.attrs!.id;
    expect(file).toMatch(/^[0-9a-f]{32}$/);
    expect(lines()).toBe(1);
    expect(lib.waitingInk(false)).toEqual([]);
    await place(sure, { again: true });
    expect(nodes(note().doc, 'picture')[0]!.attrs!.id).toBe(file);
    expect(lines()).toBe(1);
  });
  it('never change a letter, whatever the page answers', async () => {
    await bring(one);
    const all = everything();
    const doc: NoteDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Other' }] }] };
    expect(await place(() => ({ sure: true, doc }))).toMatchObject({ failed: 1 });
    expect(await place(() => Promise.reject(new Error('gone')))).toMatchObject({ failed: 1 });
    expect(copies).toEqual([]);
    expect(everything()).toBe(all);
    expect(lib.waitingInk(false)).toEqual([id(1)]);
  });
  it('placed while someone writes in the note never go over the new words', async () => {
    await bring(one);
    let first = true;
    await place(() => {
      if (first) write(1, 'Typed just now');
      first = false;
      return { sure: true };
    });
    expect(JSON.stringify(note().doc)).toContain('Typed just now');
    expect(answers()).toHaveLength(1);
    expect(lines()).toBe(0);
  });
  it('of one note that cannot be read do not hold up the others', async () => {
    const notes = [1, 2, 3].map((n) => oldNote(n, { body: `Words ${n}` }));
    await bring({ notes, files: [1, 2, 3].map((n) => inkOf(n)) });
    const out = await place((job) =>
      JSON.stringify(job.doc).includes('Words 2') ? Promise.reject(new Error('gone')) : { sure: true },
    );
    expect(out).toEqual({ done: 3, failed: 1, stopped: false });
    expect(opened).toBe(2);
    expect([1, 2, 3].map(lines)).toEqual([1, 0, 1]);
    expect(lib.waitingInk(false)).toEqual([id(2)]);
  });
  it('of the note that is open come last', async () => {
    const notes = [1, 2, 3].map((n) => oldNote(n, { body: `Words ${n}` }));
    await bring({ notes, files: [1, 2, 3].map((n) => inkOf(n)) });
    await place(sure, { last: id(1) });
    expect(jobs.map((j) => /Words \d/.exec(JSON.stringify(j.doc))![0])).toEqual(['Words 2', 'Words 3', 'Words 1']);
  });
  it('go on where they were stopped', async () => {
    const notes = [1, 2, 3].map((n) => oldNote(n, { body: `Words ${n}` }));
    await bring({ notes, files: [1, 2, 3].map((n) => inkOf(n)) });
    expect(await place(sure, { stop: () => lines(1) > 0 })).toEqual({ done: 1, failed: 0, stopped: true });
    expect(await place()).toEqual({ done: 2, failed: 0, stopped: false });
  });
  it('without a place are shown beside those that have one', async () => {
    await bring(one);
    await place(() => ({ sure: true, unplaced: 1 }));
    expect(lines()).toBe(1);
    expect(answers()).toHaveLength(1);
    expect(lib.oldInk().notes[id(1)]).toMatchObject({ how: 'real', pictured: 1 });
  });
  it('keep an older text of the very same moment', async () => {
    const updatedAt = Date.UTC(2026, 9, 5);
    const rev = { id: `rev:${id(1)}`, kind: 'revisions', noteId: id(1), list: [{ id: 'r', at: updatedAt, title: 'Bodies', body: 'Older' }] }; // prettier-ignore
    await bring({ notes: [{ ...one.notes[0]!, updatedAt }], files: [inkOf(1), rev] });
    const was = note().doc;
    await place();
    expect(lib.versions(id(1)).map((v) => v.at)).toEqual([updatedAt + 1, updatedAt]);
    expect(lib.readVersion(id(1), updatedAt + 1)).toEqual(was);
  });
  it('with no stroke in them change nothing', async () => {
    await bring({ ...one, files: [inkOf(1, { strokes: [] })] });
    const { rev } = note();
    await place();
    expect(opened).toBe(1);
    expect(note().rev).toBe(rev);
    expect(sumOfInk(lib.oldInk()).notes).toBe(0);
    expect(lib.waitingInk(false)).toEqual([]);
  });
});
