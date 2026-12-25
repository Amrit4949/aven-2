/* Everything typed that may not be on disk yet: the savers of notes, the one open and any left
   behind while saving fails, what Home keeps as settings, and comments. The window says it is saved
   only when all of it is, and closing asks all of it. */

import type { Why } from '../../shared/api';
import { textDoc } from '../../shared/doc/types';
import type { Pad } from '../../shared/pads';
import { ask } from './ask';
import { library } from './library';
import type { Saver, SaveState } from './saver';
import { asTrouble } from './trouble';

export interface Held {
  saver: Saver;
  notebookId: string;
}
/** By the id of the note. A saver stands here only while it holds words. */
const holding = new Map<string, Held>();
/** Settings and comments that could not be written: what is still wanted, how to write it, and why it failed. */
const unkept = new Map<string, { value: unknown; write: () => Promise<unknown>; why: Why }>();
/** The newest write of each: only that one may say what is still waiting. */
const latest = new Map<string, number>();
let writes = 0;
let writing: Promise<unknown> = Promise.resolve();
let again: ReturnType<typeof setTimeout> | undefined;
let tell: (saving: SaveState, why: Why | null) => void = () => undefined;

export function onSaving(hear: typeof tell): void {
  tell = hear;
}

function say(): void {
  const all = [...holding.values()];
  const why = all.find((h) => h.saver.trouble)?.saver.trouble ?? [...unkept.values()][0]?.why ?? null;
  tell(why ? 'trouble' : all.length ? 'saving' : 'saved', why);
}

/** Each saver calls this whenever its state changes. */
export function noted(id: string, held: Held): void {
  if (held.saver.clean) holding.delete(id);
  else holding.set(id, held);
  say();
}

/** The saver of a note whose words are not all on disk, if there is one. */
export const holder = (id: string): Held | undefined => holding.get(id);
export const heldNotes = (): [string, Held][] => [...holding];
/** Before a note is changed past the window: true once none of its words wait here. */
export const written = async (id: string): Promise<boolean> => (await holding.get(id)?.saver.flush()) ?? true;

/** Writes a setting. If it cannot be written it is kept here and tried again. */
export const keepSetting = (key: string, value: unknown): Promise<void> =>
  keep(key, value, () => library.saveSetting(key, value));

/** A comment as typed. It waits here like a setting until it is written. */
export interface TypedComment {
  noteId: string;
  id: string;
  quote: string;
  text: string;
}
const COMMENT = 'comment-';
const TASK = 'task-';
const PICTURE = 'picture-';
/** Words typed over what was read in a picture. */
export const keepPictureWords = (id: string, words: string): Promise<void> =>
  keep(`${PICTURE}${id}`, words, () => library.savePictureWords(id, words));
/** The words of a task as typed over. They wait here like a setting until they are written. */
export const keepTaskText = (id: string, text: string): Promise<void> =>
  keep(`${TASK}${id}`, text, () => library.saveTask(id, { text }));
export const keepComment = ({ noteId, ...comment }: TypedComment): Promise<void> =>
  keep(`${COMMENT}${comment.id}`, comment, async () => {
    // A note that was never written must be in the library before its comment.
    await holding.get(noteId)?.saver.flush();
    await library.saveComment(noteId, comment);
  });

function keep(key: string, value: unknown, write: () => Promise<unknown>): Promise<void> {
  const mine = (writes += 1);
  latest.set(key, mine);
  // This value takes the place of any that was still waiting, and waits itself until it is written.
  const before = unkept.get(key);
  if (before) unkept.set(key, { value, write, why: before.why });
  const done = write().then(
    () => {
      if (latest.get(key) === mine) unkept.delete(key);
      say();
    },
    (e: unknown) => {
      if (latest.get(key) !== mine) return;
      unkept.set(key, { value, write, why: asTrouble(e).why });
      say();
      clearTimeout(again);
      again = setTimeout(retry, 3000);
    },
  );
  writing = Promise.all([writing, done]);
  return done;
}
function retry(): void {
  for (const [key, { value, write }] of unkept) void keep(key, value, write);
}
export const unkeptSettings = (): Record<string, unknown> =>
  Object.fromEntries(
    [...unkept]
      .filter(([key]) => ![COMMENT, TASK, PICTURE].some((p) => key.startsWith(p)))
      .map(([key, { value }]) => [key, value]),
  );

/** Saves everything now. Answers whether nothing is left that exists only in this window. */
export async function flushAll(): Promise<boolean> {
  const notes = await Promise.all([...holding.values()].map((h) => h.saver.flush()));
  retry();
  await writing;
  return notes.every(Boolean) && unkept.size === 0;
}
/** Whether nothing is waiting at this moment. */
export const allSaved = (): boolean => holding.size === 0 && unkept.size === 0;

/** What a setting is called when its words have to be kept aside. */
const PADS: Record<string, string> = { scratchPads: 'Scratch pads', quickNote: 'Quick note', newTask: 'A new task' };

const wordsOf = (value: unknown): string => {
  if (Array.isArray(value)) return (value as Pad[]).map((p) => `${p.title}\n${p.text}`).join('\n\n');
  if (typeof value !== 'object' || value === null) return String(value);
  const { quote, text } = value as TypedComment;
  return `On “${quote}”:\n${text}`;
};

/** Writes what could not be saved into small files beside the library, for the next start.
    Answers whether every word is in one. */
export async function keepAside(): Promise<boolean> {
  const notes = [...holding].map(async ([id, h]) => ask('note.rescue', id, h.notebookId, h.saver.unsaved()));
  const pads = [...unkept].flatMap(([key, { value }]) => {
    const title = key.startsWith(COMMENT)
      ? 'Comment'
      : key.startsWith(TASK)
        ? 'Task'
        : key.startsWith(PICTURE)
          ? 'Words of a picture'
          : PADS[key];
    return title ? [ask('note.rescue', key, 'inbox', { title, doc: textDoc(wordsOf(value)) })] : [];
  });
  // One that fails must not stop the others.
  const done = await Promise.allSettled([...notes, ...pads]);
  return done.every((d) => d.status === 'fulfilled');
}
