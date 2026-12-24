/* The old app's Drive folder with made-up notes and pen marks, a library as phase 02 left it, and a judge who
   knows which words each stroke was drawn for. */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { getSchema } from '@tiptap/core';
import { noteSchema } from '../../src/editor/schema';
import { Library } from '../../src/main/library/library';
import { bringIn } from '../../src/main/old/bring';
import { openDrive } from '../../src/main/old/drive';
import type { NoteDoc } from '../../src/shared/doc/types';
import { packPoints } from '../../src/shared/ink/points';
import { readBody } from '../../src/shared/legacy/markdown';
import { colourOf, type OldStroke } from '../../src/shared/legacy/strokes';
import type { Truth } from './oldInk';

export { AGE_GAPS, drawOn, madeNotes, otherGaps } from './oldInk';
export { readBody };

/** A plain grey picture of this size. */
export function picture(width: number, height: number): Buffer {
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8; // bits for each dot; the rest says: grey, nothing special
  const dots = Buffer.alloc((width + 1) * height, 200);
  for (let y = 0; y < height; y += 1) dots[y * (width + 1)] = 0;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    part('IHDR', head),
    part('IDAT', deflateSync(dots)),
    part('IEND', Buffer.alloc(0)),
  ]);
}

/** One blue pen stroke through these places. */
export const strokeAt = (places: [number, number][]): OldStroke => ({
  tool: 'pen',
  colour: 'blue',
  size: 2,
  pts: packPoints(
    places.map(([x, y]) => ({ x, y, p: 0.5 })),
    10,
  ),
});

export interface OldCase {
  id: string;
  title: string;
  body: string;
  strokes: OldStroke[];
}
export function writeFolder(folder: string, cases: OldCase[], pictures: Record<string, [number, number]>): void {
  for (const part of ['notes', 'ink', 'attachments']) mkdirSync(path.join(folder, part), { recursive: true });
  for (const [id, [w, h]] of Object.entries(pictures))
    writeFileSync(path.join(folder, 'attachments', `${id}.png`), picture(w, h));
  cases.forEach((c, i) => {
    const at = new Date(Date.UTC(2026, 9, 3, 6, i)).toISOString();
    const head = [
      'aven: 1',
      `id: "${c.id}"`,
      `title: ${JSON.stringify(c.title)}`,
      'notebook: "Polity"',
      `created: "${at}"`,
      `updated: "${at}"`,
      `bodyLength: ${c.body.length}`,
    ];
    writeFileSync(
      path.join(folder, 'notes', `Note ${i}--${c.id.slice(-8)}.md`),
      `---\n${head.join('\n')}\n---\n${c.body}`,
    );
    const ink = { version: 1, width: 760, height: 1000, strokes: c.strokes, points: 0, updatedAt: Date.parse(at) };
    writeFileSync(path.join(folder, 'ink', `${c.id}.json`), JSON.stringify(ink));
  });
}

/** A library into which phase 02 brought this folder: the marks wait in it. */
export async function asPhase02(folder: string, library: string): Promise<void> {
  const lib = new Library(library);
  const old = await openDrive(folder);
  await bringIn(lib, old, {
    from: 'drive',
    leave: { empty: true, samples: true },
    stop: () => false,
    tell: () => undefined,
  });
  lib.close();
}

const schema = getSchema(noteSchema());
export interface Judged {
  right: number;
  wrong: number;
  all: number;
}
/** Goes to the words each stroke was drawn for, and looks whether its mark is there. */
export function judge(doc: NoteDoc, strokes: OldStroke[], truth: Truth[]): Judged {
  const note = schema.nodeFromJSON(doc);
  let right = 0;
  truth.forEach((t, i) => {
    const s = strokes[i]!;
    const color = colourOf(s);
    let there = 0;
    let all = 0;
    // A tick belongs to its line; the nearest word of it may be another one than the first or the last.
    const [from, to] = t.kind === 'tick' ? [Math.max(0, t.from - 30), Math.min(note.content.size, t.to + 30)] : [t.from, t.to]; // prettier-ignore
    note.nodesBetween(from, to, (n, pos) => {
      if (!n.isText) return;
      const length = Math.min(to, pos + n.nodeSize) - Math.max(from, pos);
      all += length;
      const has = n.marks.some((m) =>
        t.kind === 'tick'
          ? m.type.name === 'ink' && m.attrs.color === color
          : m.type.name === t.kind && (t.kind === 'strike' || m.attrs.color === color),
      );
      if (has) there += length;
    });
    if (t.kind === 'tick' ? there > 0 : there >= all / 2 && all > 0) right += 1;
  });
  return { right, wrong: truth.length - right, all: truth.length };
}
