/* Videos away from the screen: which files are taken for videos, given to the player in parts without reading all of
   them, their kept length, their words, Markdown, and what AI apps are told and may do. All of it is made up. */
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, truncateSync, writeSync } from 'node:fs';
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
import { filesIn, Kit as DriveKit } from './fixtures/copyKit';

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

describe('the Drive copy', () => {
  it('holds a video as it holds other files, under its own ending, and brings it back with its length', async () => {
    const here = new DriveKit();
    const other = new DriveKit();
    const bytes = Buffer.from('made-up bytes of a lecture');
    const file = here.lib.addFile(bytes, { kind: 'document', name: 'Class.mp4', mime: 'video/mp4' });
    here.lib.createNote({ title: 'A class', doc: doc(p('one', { type: 'video', attrs: { id: file.id, name: 'Class.mp4', width: 60 } })) }); // prettier-ignore
    here.lib.setVideoFacts(file.id, { seconds: 125, width: 640, height: 360 });
    await here.start();
    await here.copy();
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
