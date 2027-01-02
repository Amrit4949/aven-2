/* Videos away from the screen: which files are taken for videos, given to the player in parts without reading all of
   them, their kept length, their words, Markdown, and what AI apps are told and may do. All of it is made up. */
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getSchema } from '@tiptap/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { noteSchema } from '../src/editor/schema';
import { serveInParts } from '../src/main/files/serve';
import { videoMime } from '../src/main/files/sniff';
import { lostBy } from '../src/shared/agent/survives';
import { cutsRecording, readFacts } from '../src/shared/doc/read';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import { writeMarkdown } from '../src/shared/markdown/write';
import { videoName } from '../src/shared/files';
import { makeKit, p, t } from './fixtures/agentKit';
import { all, bring } from './fixtures/backKit';
import { filesIn, Kit as DriveKit, shakyDisk } from './fixtures/copyKit';

const dir = mkdtempSync(path.join(tmpdir(), 'aven-videos-'));
const large = path.join(dir, 'large.bin');
const GB = 1024 * 1024 * 1024;
beforeAll(() => {
  // Two GB, most of it a hole: a whole read of it could not be missed.
  const handle = openSync(large, 'w');
  writeSync(handle, 'starting');
  writeSync(handle, 'the middle', GB);
  closeSync(handle);
  truncateSync(large, 2 * GB);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('a video is given to the player in parts', () => {
  it('the part asked for, with 206 and its place', async () => {
    const began = performance.now();
    const answer = await serveInParts(large, 'video/mp4', `bytes=${GB}-${GB + 9}`);
    expect(answer.status).toBe(206);
    expect(answer.headers.get('content-range')).toBe(`bytes ${GB}-${GB + 9}/${2 * GB}`);
    expect(answer.headers.get('content-length')).toBe('10');
    // The rule every file of the library is given with: nothing in it runs.
    expect(answer.headers.get('content-security-policy')).toMatch(/^sandbox; default-src 'none'/);
    expect(await answer.text()).toBe('the middle');
    expect(performance.now() - began).toBeLessThan(1000);
  });
  it('and an open end is read as the player takes it, not all at once', async () => {
    const before = process.memoryUsage().arrayBuffers;
    const answer = await serveInParts(large, 'video/mp4', 'bytes=0-');
    const reader = answer.body!.getReader();
    const first = (await reader.read()).value!;
    expect(Buffer.from(first.subarray(0, 8)).toString()).toBe('starting');
    expect(first.length).toBeLessThan(1024 * 1024);
    await new Promise((done) => setTimeout(done, 300));
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(32 * 1024 * 1024);
    await reader.cancel();
  });
});

describe('whatever part is asked for', () => {
  const small = path.join(dir, 'small.bin');
  const empty = path.join(dir, 'empty.bin');
  beforeAll(() => {
    writeFileSync(small, 'ten bytes.');
    writeFileSync(empty, '');
  });
  const ask = async (file: string, range: string | null) => {
    const answer = await serveInParts(file, 'video/mp4', range);
    const words = await answer.text();
    const long = answer.headers.get('content-length');
    if (answer.status < 300) expect(Number(long), String(range)).toBe(words.length);
    return [answer.status, answer.headers.get('content-range'), words];
  };
  it('gets the right bytes, the whole file, or 416', async () => {
    const all = 'ten bytes.';
    expect(await ask(small, null)).toEqual([200, null, all]);
    expect(await ask(small, 'bytes=0-')).toEqual([206, 'bytes 0-9/10', all]);
    expect(await ask(small, 'bytes=4-6')).toEqual([206, 'bytes 4-6/10', 'byt']);
    expect(await ask(small, 'bytes=-3')).toEqual([206, 'bytes 7-9/10', 'es.']);
    expect(await ask(small, 'bytes=-500')).toEqual([206, 'bytes 0-9/10', all]);
    expect(await ask(small, 'bytes=8-99999999999999999999999')).toEqual([206, 'bytes 8-9/10', 's.']);
    for (const range of ['bytes=10-', 'bytes=5-2', 'bytes=-0', 'bytes=99999999999999999999999-'])
      expect(await ask(small, range), range).toEqual([416, 'bytes */10', '']);
    // Several parts at once, and what is no part at all.
    for (const range of ['', 'bytes=0-1,4-5', 'bytes=-', 'bytes=a-b', 'bytes=1.5-3', 'lines=0-5'])
      expect(await ask(small, range), range).toEqual([200, null, all]);
    for (const range of [null, 'bytes=-']) expect(await ask(empty, range)).toEqual([200, null, '']);
    for (const range of ['bytes=0-', 'bytes=-5']) expect(await ask(empty, range)).toEqual([416, 'bytes */0', '']);
    expect((await ask(path.join(dir, 'none.bin'), 'bytes=0-'))[0]).toBe(404);
  });
  it('and a file that is cut or goes away while it plays ends the player’s reading, and nothing else', async () => {
    const thrown: unknown[] = [];
    const hear = (e: unknown) => thrown.push(e);
    process.on('uncaughtException', hear);
    process.on('unhandledRejection', hear);
    const playing = path.join(dir, 'playing.bin');
    writeFileSync(playing, Buffer.alloc(5_000_000, 7));
    const reader = (await serveInParts(playing, 'video/mp4', 'bytes=0-')).body!.getReader();
    await reader.read();
    truncateSync(playing, 1_000_000);
    let read = 0;
    for (let part = await reader.read(); !part.done; part = await reader.read()) read += part.value.length;
    expect(read).toBeLessThan(5_000_000);
    const left = await serveInParts(playing, 'video/mp4', 'bytes=0-');
    rmSync(playing);
    await left.text().catch(() => undefined);
    const closed = await serveInParts(large, 'video/mp4', 'bytes=0-');
    await closed.body!.cancel();
    await new Promise((done) => setTimeout(done, 100));
    process.off('uncaughtException', hear);
    process.off('unhandledRejection', hear);
    expect(thrown).toEqual([]);
  });
});

const video = (attrs: Record<string, unknown> = {}): DocNode => ({ type: 'video', attrs: { id: 'a'.repeat(32), name: 'Class on rivers.mp4', ...attrs } }); // prettier-ignore
const doc = (...content: DocNode[]): NoteDoc => ({ type: 'doc', content });

describe('a video in a note', () => {
  it('is known by its ending, and a webm of sound alone is none', () => {
    expect(['a.mp4', 'a.WEBM', 'a.mov', 'a.mkv', 'mp4'].map(videoName)).toEqual([true, true, true, false, false]);
    expect(videoMime('a.webm', Buffer.from('....V_VP9....'))).toBe('video/webm');
    expect(videoMime('a.webm', Buffer.from('....A_OPUS....'))).toBeNull();
    expect([videoMime('a.mp4', Buffer.alloc(0)), videoMime('a.mov', Buffer.alloc(0))]).toEqual(['video/mp4', 'video/quicktime']); // prettier-ignore
  });
  it('keeps its name and width, and no width where none was chosen', () => {
    const schema = getSchema(noteSchema());
    const back = (n: DocNode) => (schema.nodeFromJSON(doc(p(null, n))).toJSON() as NoteDoc).content[0]!.content![0]!;
    expect(back(video({ width: 60 })).attrs).toMatchObject({ width: 60, name: 'Class on rivers.mp4' });
    expect(back(video()).attrs).toMatchObject({ width: null });
  });
  it('has its name among the words, and its file among the note’s', () => {
    const facts = readFacts(doc(p(null, t('Watch '), video())));
    expect(facts.text).toContain('Class on rivers.mp4');
    expect(facts.files).toEqual(['a'.repeat(32)]);
    expect(facts.has).toContain('video');
    expect(facts.words).toBe(5);
  });
  it('taken out, leaves the text with it in the history', () => {
    expect(cutsRecording(JSON.stringify(doc(p(null, video()))), doc(p(null)))).toBe(true);
    expect(cutsRecording(JSON.stringify(doc(p(null, video()))), doc(p(null, video({ width: 50 }))))).toBe(false);
  });
  it('is a link in Markdown, called a video', () => {
    const md = writeMarkdown(doc(p(null, video())), { file: () => 'files/x.mp4', note: () => null });
    expect(md.trim()).toBe('[Video: Class on rivers.mp4](files/x.mp4)');
  });
  it('is said to an AI app with its length, which cannot write one', async () => {
    const kit = makeKit();
    const file = kit.lib.addFile(Buffer.from('made-up bytes of a video'), { kind: 'document', name: 'Class.mp4', mime: 'video/mp4' }); // prettier-ignore
    const note = kit.lib.createNote({ doc: doc(p('one', t('Here: '), { type: 'video', attrs: { id: file.id, name: 'Class.mp4', width: 50 } })) }); // prettier-ignore
    kit.lib.setVideoFacts(file.id, { seconds: 125, width: 640, height: 360 });
    kit.lib.setVideoFacts(file.id, { seconds: 5, width: 1, height: 1 });
    expect(kit.lib.filesInfo([file.id])[0]!.seconds).toBe(125);
    const read = await kit.call('read_note', { note: note.id });
    const [block] = read.blocks as { markdown: string; fixed?: string }[];
    expect(block!.markdown).toContain('<span data-video="a video" data-length="2:05">Class.mp4</span>');
    expect(block!.fixed).toContain('a video');
    expect(lostBy(note.doc.content[0]!, getSchema(noteSchema()))).toBe('a video');
    for (const markdown of ['New <span data-video="x">words</span>', '<video src="x.mp4"></video>'])
      await expect(kit.call('edit_note', { note: note.id, rev: 1, edits: [{ do: 'after', block: 'one', markdown }] })).rejects.toThrow(); // prettier-ignore
    // Words beside it are changed in place, and it stays as it was.
    await kit.call('replace_words', { note: note.id, rev: 1, block: 'one', words: 'Here', with: 'There' });
    expect(kit.lib.readNote(note.id).doc.content[0]!.content![1]!.attrs).toMatchObject({ id: file.id, width: 50 });
    kit.close();
  });
});

describe('what a video says of itself', () => {
  it('is written for a document only, once, and never over what a picture or a recording is', () => {
    const kit = makeKit();
    const row = (id: string) => kit.lib.db.prepare('SELECT * FROM files WHERE id = ?').get(id);
    const before = [kit.ids.picture, kit.ids.recording].map(row);
    for (const id of [kit.ids.picture, kit.ids.recording, 'f'.repeat(32), "x' OR '1'='1"])
      kit.lib.setVideoFacts(id, { seconds: 5, width: 9, height: 9 });
    expect([kit.ids.picture, kit.ids.recording].map(row)).toEqual(before);
    const file = kit.lib.addFile(Buffer.from('made-up video'), { kind: 'document', name: 'a.mp4', mime: 'video/mp4' });
    const was = row(file.id);
    for (const facts of [{}, null, { seconds: -1, width: 1, height: 1 }, { seconds: NaN, width: 1, height: 1 }])
      kit.lib.setVideoFacts(file.id, facts as { seconds: number; width: number; height: number });
    expect(row(file.id)).toEqual(was);
    const more = { seconds: 7, width: 64, height: 36, name: 'other.exe', mime: 'text/html' };
    kit.lib.setVideoFacts(file.id, more);
    expect(row(file.id)).toEqual({ ...was, seconds: 7, width: 64, height: 36 });
    kit.close();
  });
});

describe('the Drive copy', () => {
  it('holds a video as it holds other files, under its own ending, and brings it back with its length', async () => {
    const here = new DriveKit();
    const other = new DriveKit();
    const bytes = Buffer.from('made-up bytes of a lecture');
    const file = here.lib.addFile(bytes, { kind: 'document', name: 'Class.mp4', mime: 'video/mp4' });
    here.lib.createNote({ title: 'A class', doc: doc(p('one', { type: 'video', attrs: { id: file.id, name: 'Class.mp4', width: 60 } })) }); // prettier-ignore
    here.lib.setVideoFacts(file.id, { seconds: 125, width: 640, height: 360 });
    await here.start();
    // It may be 200 MB: written once, and looked at by no later round, also when its note changes.
    const touched: string[] = [];
    const disk = shakyDisk((call, [name]) => void (String(name).includes(file.id) && touched.push(call)));
    await here.copy({ disk });
    expect(touched.filter((call) => call === 'write')).toHaveLength(1);
    touched.length = 0;
    const [note] = here.lib.list({}).notes;
    here.lib.saveNote(note!.id, { title: 'A class of today' }, note!.rev);
    expect((await here.copy({ disk })).wrote).toBeGreaterThan(0);
    here.restart();
    await here.copy({ disk });
    expect(touched).toEqual([]);
    const held = [...filesIn(here.root).keys()];
    expect(held.some((name) => name.endsWith(`${file.id}.mp4`))).toBe(true);
    const report = await bring(other, here.parent);
    expect(report.files).toMatchObject({ added: 1, missing: 0, damaged: 0 });
    expect(all(other.lib).files).toEqual(all(here.lib).files);
    expect(readFileSync(other.lib.fileOf(file.id)!.path)).toEqual(bytes);
    here.close();
    other.close();
  });
});
