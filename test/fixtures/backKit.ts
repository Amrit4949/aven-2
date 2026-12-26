/* What the tests of bringing back share: a library with something of everything in it, every row of a library, and one
   run. All made up. */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { BringBack, type BackOptions } from '../../src/main/drive/back';
import { RealDisk, type Disk } from '../../src/main/drive/disk';
import { openCopyOf } from '../../src/main/drive/look';
import type { Library } from '../../src/main/library/library';
import type { BroughtBack } from '../../src/shared/back';
import { doc, type Kit } from './copyKit';
import { randomNote } from './randomNote';
import { fill } from './study';

export const PNG = (n: number) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, n, n >> 8, 7]);
export const picture = (id: string) => ({ type: 'picture', attrs: { id, caption: 'x' } });
export const save = (lib: Library, id: string, change: object) => lib.saveNote(id, change, lib.readNote(id).rev);

/** Every row that is to be the same, table by table. */
export function all(lib: Library, without: string[] = []): Record<string, unknown[]> {
  const of = (sql: string) => lib.db.prepare(sql).all();
  const tables: Record<string, string> = {
    notes: 'SELECT * FROM notes ORDER BY id',
    tags: 'SELECT * FROM note_tags ORDER BY noteId, tag',
    comments: 'SELECT * FROM comments ORDER BY noteId, createdAt, rowid',
    versions: 'SELECT * FROM versions ORDER BY noteId, at',
    legacy: 'SELECT * FROM legacy ORDER BY kind, oldId',
    files: 'SELECT * FROM files ORDER BY id',
    inNotes: 'SELECT * FROM note_files ORDER BY noteId, fileId',
    links: 'SELECT * FROM links ORDER BY fromId, toId',
    find: 'SELECT * FROM find ORDER BY noteId',
    spaces: 'SELECT * FROM spaces ORDER BY id',
    notebooks: 'SELECT * FROM notebooks ORDER BY id',
    tagList: 'SELECT * FROM tags ORDER BY path',
    tasks: 'SELECT * FROM tasks ORDER BY id',
    searches: 'SELECT * FROM searches ORDER BY id',
    settings:
      "SELECT * FROM settings WHERE key NOT IN ('drive', 'ai', 'backAsked', 'backRun', 'broughtBack') ORDER BY key",
  };
  return Object.fromEntries(Object.entries(tables).filter(([k]) => !without.includes(k)).map(([k, sql]) => [k, of(sql)])); // prettier-ignore
}
export const whole = (lib: Library) =>
  (lib.db.prepare('SELECT id FROM files').all() as { id: string }[]).every(
    ({ id }) => existsSync(lib.fileOf(id)!.path) && lib.fileSize(id) === readFileSync(lib.fileOf(id)!.path).length,
  );

export async function look(to: Kit, from: string, disk: Disk = new RealDisk()) {
  return openCopyOf(disk, to.lib, from, path.join(to.dir, 'BackWork', String(to.now())));
}
export async function bring(to: Kit, from: string, on: Partial<BackOptions> = {}): Promise<BroughtBack> {
  const disk = on.disk ?? new RealDisk();
  const { look: seen, opened } = await look(to, from, disk);
  if (!opened) throw new Error(JSON.stringify(seen));
  const report = await new BringBack(to.lib, opened, { disk, history: true, stop: () => false, tell: () => undefined, ...on }).run(); // prettier-ignore
  if (!report) throw new Error('nothing');
  return report;
}

/** A library with something of everything in it. */
export function full(lib: Library): string[] {
  fill(lib);
  const files = [1, 2, 3].map(
    (n) => lib.addFile(PNG(n), { kind: 'picture', mime: 'image/png', words: `राज्य ${n}` }).id,
  );
  const book = lib.saveNotebook({ name: 'Polity again', spaceId: lib.saveSpace({ name: 'Mains again' }).id }).id;
  for (let i = 0; i < 40; i += 1) {
    const made = randomNote(i + 1, files);
    const note = lib.createNote({ title: i % 9 ? `Random ${i}` : '', notebookId: i % 2 ? book : 'inbox', doc: made.doc, tags: i % 3 ? ['polity/x', 'क'] : [], page: { width: 'wide' } }); // prettier-ignore
    for (const id of made.comments) lib.saveComment(note.id, { id, quote: 'q', text: `about ${id}` });
  }
  const some = lib.list({ query: 'Random' }).notes.map((n) => n.id);
  save(lib, some[0]!, { doc: doc('a later text') });
  lib.trash([some[1]!, some[2]!]);
  lib.pin([some[3]!], true);
  lib.saveSetting('folds', { [some[4]!]: { b: true } });
  lib.saveSetting('scratchPads', [{ id: 'p', title: 'Pad', text: 'typed on Home' }]);
  lib.saveSetting('ai', { on: true });
  lib.removeTask(lib.addTask('gone').id);
  lib.removeNotebook(lib.saveNotebook({ name: 'Gone' }).id);
  lib.addFile(Uint8Array.of(9, 9), { kind: 'document', name: 'Loose.pdf', mime: 'application/pdf' });
  lib.keepOld('note', 'old-1', '{"title":"as it was"}', some[0]!, 1);
  return some;
}
