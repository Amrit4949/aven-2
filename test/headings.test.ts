/* Links to headings: the words after "#" as Markdown readers make them, what the chips and "Linked from" call them,
   the Drive copy's and export's links, and what an AI app is shown. */
import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { noteSchema } from '../src/editor/schema';
import { findHeading, headingsOf, isHeadingLink } from '../src/shared/doc/headings';
import type { DocNode, NoteDoc } from '../src/shared/doc/types';
import { lostBy } from '../src/shared/agent/survives';
import { readAppMarkdown } from '../src/shared/agent/read';
import { writeBlock } from '../src/shared/agent/write';
import { anchorsOf, slugOf } from '../src/shared/markdown/anchors';
import { writeMarkdown } from '../src/shared/markdown/write';
import { lib } from './fixtures/oldRun';

const t = (text: string, marks?: DocNode['marks']): DocNode => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const p = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
const h = (level: number, bid: string | null, ...content: DocNode[]): DocNode => ({
  type: 'heading',
  attrs: { level, ...(bid ? { bid } : {}) },
  content,
});
const doc = (...content: DocNode[]): NoteDoc => ({ type: 'doc', content });

describe('the words after "#"', () => {
  it('are small letters with "-" for spaces and no signs, Hindi whole with its signs and joiners', () => {
    expect(slugOf('Money Bill (Article 110)?')).toBe('money-bill-article-110');
    expect(slugOf('A  b_c-d')).toBe('a--b_c-d');
    expect(slugOf('संविधान की प्रस्तावना।')).toBe('संविधान-की-प्रस्तावना');
    expect(slugOf('क्‍ष और ज्ञ')).toBe('क्‍ष-और-ज्ञ');
    expect(slugOf('राज्‌य ✓')).toBe('राज्‌य-');
  });

  it('count every heading of the file, its title too: -1, -2 for the same words', () => {
    const of = anchorsOf(
      'Rivers',
      doc(
        h(1, 'a', t('Rivers')),
        h(2, 'b', t('Ganga')),
        { type: 'callout', content: [h(3, 'c', t('Ganga'))] },
        h(1, 'd', t('Ganga')),
        h(2, 'e', t('Ganga-1')),
      ),
    );
    expect(['a', 'b', 'c', 'd', 'e'].map(of)).toEqual(['rivers-1', 'ganga', 'ganga-1', 'ganga-2', 'ganga-1-1']);
    // An old link names its heading by its words; a heading that is not there has none.
    expect(of('  GANGA ')).toBe('ganga');
    expect(of('Indus')).toBeNull();
  });

  it('take the number of a comment as the reader sees it in the heading', () => {
    const marked = t('Tides', [{ type: 'comment', attrs: { id: 'c1' } }]);
    const of = anchorsOf('N', doc(h(1, 'a', marked)), [{ id: 'c1' }]);
    expect(of('a')).toBe('tides1');
  });
});

describe('links to a heading', () => {
  const link = (attrs: Record<string, unknown>): DocNode => ({ type: 'noteLink', attrs: { label: null, ...attrs } });

  it('are the ones made with the heading’s words after the note’s name', () => {
    expect(isHeadingLink({ anchor: 'x', title: 'Note › Part', label: null })).toBe(true);
    expect(isHeadingLink({ anchor: 'Part', title: 'Note', label: null })).toBe(false);
    expect(isHeadingLink({ anchor: 'x', title: 'Note › Part', label: 'mine' })).toBe(false);
    expect(findHeading(headingsOf(doc(h(2, 'k', t('A '), t('part')))), 'k')?.words).toBe('A part');
    // An empty heading line, left where the words were cut away, is no heading to go to.
    expect(findHeading(headingsOf(doc(h(2, 'k'), h(2, 'l', t('Other')))), 'k')).toBeUndefined();
  });

  it('stand in Markdown as the other note’s file with "#" and the heading’s words of today', () => {
    const other = doc(h(1, 'k1', t('संविधान')), h(2, 'k2', t('संविधान')));
    const of = anchorsOf('Polity', other);
    const own = anchorsOf('Here', doc(h(2, 'me', t('This part'))));
    const text = writeMarkdown(
      doc(
        p(link({ id: 'o', anchor: 'k2', title: 'Polity › Old words' })),
        p(link({ id: 'self', anchor: 'me', title: 'Here › This part' })),
        p(link({ id: 'o', anchor: 'gone', title: 'Polity › Was' })),
      ),
      {
        file: () => null,
        note: (id) => (id === 'o' ? '../Notes/Polity.md' : null),
        own: 'self',
        heading: (id, anchor) => (id === 'o' ? of(anchor) : own(anchor)),
      },
    );
    expect(text).toContain('[Polity › Old words](<../Notes/Polity.md#संविधान-1>)');
    expect(text).toContain('[Here › This part](#this-part)');
    expect(text).toContain('[Polity › Was](../Notes/Polity.md)');
  });

  it('come back from an AI app’s Markdown as they went, with the heading’s id', () => {
    const block = p(link({ id: 'n1', anchor: '4bq9x0c1aa', title: 'Polity › Money Bill' }));
    const schema = getSchema(noteSchema());
    expect(lostBy(block, schema)).toBeNull();
    const [back] = readAppMarkdown(writeBlock(block), {
      files: new Set(),
      comments: new Set(),
      noteTitle: () => 'Polity',
    });
    expect(back!.content![0]!.attrs).toMatchObject({ id: 'n1', anchor: '4bq9x0c1aa', title: 'Polity › Money Bill' });
  });

  it('are named in "Linked from" with the heading’s words of today, also of a heading without an id', () => {
    const target = lib.createNote({ title: 'Parliament', doc: doc(h(2, null, t('Money Bill'))) });
    // As the editor names a heading that the stored note gives no id.
    const [words] = lib.headingNames([[target.id, 'Money Bill']]);
    expect(words).toBe('Money Bill');
    const row = lib.db.prepare('SELECT doc FROM notes WHERE id = ?').get(target.id) as { doc: string };
    expect(row.doc).not.toContain('bid');
    const from = lib.createNote({
      title: 'Bills',
      doc: doc(p(t('See '), link({ id: target.id, anchor: 'Money Bill', title: 'Parliament › Money Bill' }))),
    });
    const [found] = lib.linksTo(target.id);
    expect(found).toMatchObject({ id: from.id, line: 'See Parliament › Money Bill' });
  });

  it('a renamed heading marks the linking notes for the Drive copy, and changes no note of theirs', () => {
    const target = lib.createNote({ title: 'Target', doc: doc(h(2, 'k', t('Before'))) });
    const from = lib.createNote({
      title: 'Source',
      doc: doc(p(link({ id: target.id, anchor: 'k', title: 'Target › Before' }))),
    });
    // The source has a file in the copy.
    lib.db
      .prepare("INSERT INTO copied (kind, id, path, hash, at) VALUES ('md', ?, 'Inbox/Source.md', 'x', 0)")
      .run(from.id);
    lib.db.prepare('DELETE FROM outbox').run();
    const before = JSON.stringify(lib.db.prepare('SELECT * FROM notes WHERE id = ?').get(from.id));
    const marked = () => (lib.db.prepare("SELECT id FROM outbox WHERE kind = 'note'").all() as { id: string }[]).map((r) => r.id); // prettier-ignore
    let rev = lib.saveNote(target.id, { doc: doc(h(2, 'k', t('Before')), p(t('More words.'))) }, target.rev);
    expect(marked()).toEqual([target.id]);
    lib.saveNote(target.id, { doc: doc(h(2, 'k', t('After')), p(t('More words.'))) }, (rev as { rev: number }).rev);
    expect(marked().sort()).toEqual([target.id, from.id].sort());
    expect(JSON.stringify(lib.db.prepare('SELECT * FROM notes WHERE id = ?').get(from.id))).toBe(before);
  });
});
