/* An old library made of plain records, as each reader gives one. The words are invented. */
import type { OldFile, OldLibrary, OldNote, OldRecord } from '../../src/main/old/types';

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const START = Date.UTC(2026, 9, 1);
export const oldNote = (n: number | string, more: OldRecord = {}): OldNote => ({
  id: typeof n === 'number' ? id(n) : n,
  title: '',
  body: '',
  boxes: [],
  notebookId: 'nb-inbox',
  tags: [],
  kind: 'note',
  captureMeta: null,
  pinned: false,
  deleted: false,
  createdAt: START + 1,
  updatedAt: START + 5003,
  ...more,
});
export const png = (n: number) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, n]);

export interface Shape {
  notes?: OldNote[];
  notebooks?: OldRecord[];
  tasks?: OldRecord[];
  meta?: OldRecord;
  /** Records beside the notes, with their bytes in `bytes`. */
  files?: OldRecord[];
}
export function oldLibrary(shape: Shape): OldLibrary {
  const files = new Map((shape.files ?? []).map((f) => [String(f.id), f]));
  return {
    notes: shape.notes ?? [],
    notebooks: (shape.notebooks ?? []) as OldLibrary['notebooks'],
    tasks: (shape.tasks ?? []) as OldLibrary['tasks'],
    meta: shape.meta ?? {},
    attachments: [...files.keys()],
    one: (key) => {
      const f = files.get(key);
      if (!f) return Promise.resolve(null);
      const { bytes, ...facts } = f;
      return Promise.resolve({ facts, bytes: (bytes as Uint8Array | undefined) ?? null } satisfies OldFile);
    },
    unchanged: () => Promise.resolve(true),
    close: () => Promise.resolve(),
  };
}
