/* Comments on words: what the library keeps of them. No row is ever removed, the note itself is not touched,
   and mending a damaged library keeps what was written into one after the safety copy. */
import { beforeEach, describe, expect, it } from 'vitest';
import { textDoc } from '../src/shared/doc/types';
import { lib } from './fixtures/oldRun';

beforeEach(() => {
  lib.db.exec('PRAGMA synchronous = OFF'); // not asked about the disk here
});
const notes = () => lib.db.prepare('SELECT * FROM notes ORDER BY id').all();
const rows = () => lib.db.prepare('SELECT * FROM comments ORDER BY id').all();

describe('comments', () => {
  it('are made, edited and finished, and change no note', () => {
    const note = lib.createNote({ title: 'Parliament', doc: textDoc('The Council of States') });
    const before = notes();
    const first = lib.saveComment(note.id, { id: 'c1', quote: 'Council', text: '  Also the upper house  ' });
    expect(first).toMatchObject({ id: 'c1', quote: 'Council', text: 'Also the upper house', doneAt: null });
    expect(lib.saveComment(note.id, { id: 'c1', text: 'The Rajya Sabha' })).toMatchObject({
      quote: 'Council',
      text: 'The Rajya Sabha',
      createdAt: first.createdAt,
    });
    lib.saveComment(note.id, { quote: 'States', text: 'राज्य' });
    lib.commentDone('c1', true);
    expect(lib.comments(note.id).map((c) => [c.text, c.doneAt === null])).toEqual([
      ['The Rajya Sabha', false],
      ['राज्य', true],
    ]);
    lib.commentDone('c1', false);
    expect(lib.comments(note.id)[0]!.doneAt).toBeNull();
    expect(rows()).toHaveLength(2);
    expect(notes()).toEqual(before);
  });

  it('refuses one with no words, one for no note, and one written over another note’s', () => {
    const a = lib.createNote({ doc: textDoc('a') }).id;
    const b = lib.createNote({ doc: textDoc('b') }).id;
    lib.saveComment(a, { id: 'c1', quote: 'a', text: 'mine' });
    expect(() => lib.saveComment(a, { text: ' \n ' })).toThrow();
    expect(() => lib.saveComment('nowhere', { text: 'x' })).toThrow();
    expect(() => lib.saveComment(b, { id: 'c1', text: 'taken over' })).toThrow();
    expect(rows()).toEqual([expect.objectContaining({ noteId: a, text: 'mine' })]);
  });

  it('that are newer in the damaged library are kept by mending, and one with no words is not', () => {
    const note = lib.createNote({ id: 'n', doc: textDoc('words') }).id;
    lib.saveComment(note, { id: 'c1', quote: 'words', text: 'as in the copy' });
    lib.adoptRow('comments', {
      id: 'c1',
      noteId: note,
      quote: 'words',
      text: 'written later',
      createdAt: 1,
      doneAt: 5,
    });
    lib.adoptRow('comments', { id: 'c2', noteId: note, quote: 'w', text: 'only in the damaged one', createdAt: 2 });
    expect(lib.comments(note)).toEqual([
      expect.objectContaining({ id: 'c1', text: 'written later', doneAt: 5 }),
      expect.objectContaining({ id: 'c2' }),
    ]);
    lib.adoptRow('comments', { id: 'c1', noteId: note, quote: '', text: '', createdAt: 1 });
    expect(lib.comments(note).find((c) => c.id === 'c1')!.text).toBe('written later');
  });
});
