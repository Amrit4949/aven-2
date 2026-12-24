/* Reads `aven-export.json`, the old app's export file: format 1. No real one has been seen yet, so the
   places where it could differ (meta as a list or as an object, bytes under several names) are all read. */

import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { CannotRead, list, text, type OldLibrary, type OldNote, type OldRecord } from './types';

const withId = (v: unknown) => list(v).filter((r): r is OldRecord & { id: string } => typeof r.id === 'string');

/** A note without an id is a note all the same. It gets one that is the same at every run. */
const note = (r: OldRecord): OldNote => ({
  ...r,
  id: text(r.id) || createHash('sha256').update(JSON.stringify(r)).digest('hex').slice(0, 32),
});

/** Bytes written into JSON: base64, with or without the head of a data address, or a list of numbers. */
function bytesOf(v: unknown): Uint8Array | null {
  if (Array.isArray(v) && v.every((n) => typeof n === 'number')) return Uint8Array.from(v as number[]);
  if (typeof v !== 'string' || !v) return null;
  const bytes = Buffer.from(v.replace(/^data:[^,]*,/, ''), 'base64');
  return bytes.length ? new Uint8Array(bytes) : null;
}

export async function openBundle(file: string): Promise<OldLibrary> {
  const outline = async () => {
    const s = await stat(file);
    return `${s.size} ${s.mtimeMs}`;
  };
  const before = await outline();
  let all: OldRecord;
  try {
    all = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) as OldRecord;
  } catch {
    throw new CannotRead('unreadable');
  }
  const data = typeof all.data === 'object' && all.data !== null ? (all.data as OldRecord) : all;
  const format = Number(all.format ?? all.version ?? 1);
  if (!Array.isArray(data.notes) || format !== 1) throw new CannotRead('unreadable');
  const files = new Map<string, OldRecord>();
  const given = data.attachments;
  if (Array.isArray(given)) for (const a of withId(given)) files.set(a.id, a);
  else if (typeof given === 'object' && given !== null)
    for (const [id, a] of Object.entries(given))
      files.set(id, typeof a === 'string' ? { id, bytes: a } : { ...(a as OldRecord), id });
  const meta = Array.isArray(data.meta)
    ? Object.fromEntries(list(data.meta).map((m) => [text(m.key), m.value]))
    : ((data.meta ?? {}) as OldRecord);
  return {
    notes: list(data.notes).map(note),
    notebooks: withId(data.notebooks),
    tasks: withId(data.tasks),
    meta,
    attachments: [...files.keys()],
    one: (id) => {
      const record = files.get(id);
      if (!record) return Promise.resolve(null);
      const { bytes, data: more, dataUrl, base64, ...facts } = record;
      return Promise.resolve({ facts, bytes: bytesOf(bytes ?? dataUrl ?? base64 ?? more) });
    },
    unchanged: async () => (await outline()) === before,
    close: () => Promise.resolve(),
  };
}
