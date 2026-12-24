/* Everything typed that may not be on disk yet: the savers of notes, the one open and any left
   behind while saving fails, and what Home keeps as settings. The window says it is saved only
   when all of it is, and closing asks all of it. */

import type { Why } from '../../shared/api';
import { library } from './library';
import type { Saver, SaveState } from './saver';
import { asTrouble } from './trouble';

export interface Held {
  saver: Saver;
  notebookId: string;
}
/** By the id of the note. A saver stands here only while it holds words. */
const holding = new Map<string, Held>();
/** Settings that could not be written: the value that is still wanted, and why it failed. */
const unkept = new Map<string, { value: unknown; why: Why }>();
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

/** Writes a setting. If it cannot be written it is kept here and tried again. */
export function keepSetting(key: string, value: unknown): Promise<void> {
  const done = library.saveSetting(key, value).then(
    () => {
      unkept.delete(key);
      say();
    },
    (e: unknown) => {
      unkept.set(key, { value, why: asTrouble(e).why });
      say();
      clearTimeout(again);
      again = setTimeout(retrySettings, 3000);
    },
  );
  writing = Promise.all([writing, done]);
  return done;
}
function retrySettings(): void {
  for (const [key, { value }] of unkept) void keepSetting(key, value);
}
export const unkeptSettings = (): Record<string, unknown> =>
  Object.fromEntries([...unkept].map(([key, { value }]) => [key, value]));

/** Saves everything now. Answers whether nothing is left that exists only in this window. */
export async function flushAll(): Promise<boolean> {
  const notes = await Promise.all([...holding.values()].map((h) => h.saver.flush()));
  retrySettings();
  await writing;
  return notes.every(Boolean) && unkept.size === 0;
}
