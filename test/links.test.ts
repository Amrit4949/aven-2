/* Links between notes: the choices offered, the names of today, and what points at a note. Reading them
   changes nothing. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import { textDoc } from '../src/shared/doc/types';
import { lib } from './fixtures/oldRun';

const t = (text: string): DocNode => ({ type: 'text', text });
const link = (id: string, more: Record<string, string> = {}): DocNode => ({
  type: 'noteLink',
  attrs: { id, title: 'As it was', ...more },
});
const doc = (...content: DocNode[]): NoteDoc => ({ type: 'doc', content });
const all = () => lib.db.prepare('SELECT * FROM notes ORDER BY id').all();

/* What is asked here is not how notes reach the disk, so nobody waits for it: the quick tests share one disk,
   and on GitHub's Windows a test that writes note after note makes others pass their time. */
beforeEach(() => {
  lib.db.exec('PRAGMA synchronous = OFF');
});

describe('links between notes', () => {
  it('offers notes by name: named just so first, then beginning so, then holding it; never itself', () => {
    const open = lib.createNote({ title: 'Rivers of the north' }).id;
    for (const title of ['The great rivers', 'Rivers', 'Rivers and dams', 'Mountains']) lib.createNote({ title });
    const untitled = lib.createNote({ doc: textDoc('rivers, a first line\nmore') }).id;
    const gone = lib.createNote({ title: 'Rivers gone' }).id;
    lib.trash([gone]);
    const names = lib.linkChoices('rivers', open).map((c) => c.name);
    expect(names[0]).toBe('Rivers');
    expect(names.slice(1, 3).sort()).toEqual(['Rivers and dams', 'rivers, a first line']);
    expect(names.slice(3)).toEqual(['The great rivers']);
    expect(lib.linkChoices('', open)).toHaveLength(5);
    expect(lib.linkChoices('', open).map((c) => c.id)).toContain(untitled);
  });

  it('offers eight at most, and finds Hindi written in two ways', () => {
    for (let i = 0; i < 12; i += 1) lib.createNote({ title: `संविधान ${i}` });
    lib.createNote({ title: '\u0958लम' });
    expect(lib.linkChoices('संवि', 'none')).toHaveLength(8);
    expect(lib.linkChoices('\u0915\u093cल', 'none')[0]?.name).toBe('\u0958लम');
  });

  it('tells the name of today and whether it is in the trash; an unknown id has no answer', () => {
    const a = lib.createNote({ title: 'Old name' });
    lib.saveNote(a.id, { title: 'New name' }, a.rev);
    const b = lib.createNote({ title: 'Thrown away' }).id;
    lib.trash([b]);
    expect(lib.titles([a.id, b, 'nothing'])).toEqual([
      { id: a.id, name: 'New name', trashed: false },
      { id: b, name: 'Thrown away', trashed: true },
    ]);
  });

  it('lists what points at a note with the words round the link, and follows a new name', () => {
    const target = lib.createNote({ title: 'Parliament' });
    const long = 'राज्य '.repeat(40);
    const from = lib.createNote({
      title: 'Bills',
      doc: doc(
        { type: 'paragraph', content: [t('No link here.')] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [t(long), link(target.id), t(' passes a bill.')] }],
            },
          ],
        },
      ),
    });
    const other = lib.createNote({
      title: 'Thrown',
      doc: doc({ type: 'paragraph', content: [link(target.id, { label: 'the Houses' })] }),
    });
    lib.saveNote(target.id, { title: 'Parliament of India' }, target.rev);
    const before = all();
    const found = lib.linksTo(target.id);
    expect(found.map((f) => f.name)).toEqual(['Thrown', 'Bills']);
    expect(found[0]?.line).toBe('the Houses');
    expect(found[1]?.line.startsWith('…')).toBe(true);
    expect(found[1]?.line.endsWith('Parliament of India passes a bill.')).toBe(true);
    expect(found[1]?.line).not.toContain('No link');
    lib.trash([other.id]);
    expect(lib.linksTo(target.id).map((f) => f.id)).toEqual([from.id]);
    lib.restore([other.id]);
    lib.linkChoices('p', from.id);
    lib.titles([target.id]);
    expect(all()).toEqual(before);
    expect(lib.linksTo(from.id)).toEqual([]);
  });
});
