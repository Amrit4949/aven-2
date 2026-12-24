/* Everything typed that may not be on disk yet: the savers of notes, the one open and any left
   behind while saving fails, and what Home keeps as settings. The window says it is saved only
   when all of it is, and closing asks all of it. */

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
/** Settings that could not be written: the value that is still wanted, and why it failed. */
const unkept = new Map<string, { value: unknown; why: Why }>();
/** The newest write of each setting: only that one may say what is still waiting. */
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

/** Writes a setting. If it cannot be written it is kept here and tried again. */
export function keepSetting(key: string, value: unknown): Promise<void> {
  const mine = (writes += 1);
  latest.set(key, mine);
  // This value takes the place of any that was still waiting, and waits itself until it is written.
  const before = unkept.get(key);
  if (before) unkept.set(key, { value, why: before.why });
  const done = library.saveSetting(key, value).then(
    () => {
      if (latest.get(key) === mine) unkept.delete(key);
      say();
    },
    (e: unknown) => {
      if (latest.get(key) !== mine) return;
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
/** Whether nothing is waiting at this moment. */
export const allSaved = (): boolean => holding.size === 0 && unkept.size === 0;

/** What a setting is called when its words have to be kept aside. */
const PADS: Record<string, string> = { scratchPads: 'Scratch pads', quickNote: 'Quick note' };

const wordsOf = (value: unknown): string =>
  Array.isArray(value) ? (value as Pad[]).map((p) => `${p.title}\n${p.text}`).join('\n\n') : String(value);

/** Writes what could not be saved into small files beside the library, for the next start.
    Answers whether every word is in one. */
export async function keepAside(): Promise<boolean> {
  const notes = [...holding].map(async ([id, h]) => ask('note.rescue', id, h.notebookId, h.saver.unsaved()));
  const pads = [...unkept]
    .filter(([key]) => PADS[key])
    .map(([key, { value }]) => ask('note.rescue', key, 'inbox', { title: PADS[key], doc: textDoc(wordsOf(value)) }));
  // One that fails must not stop the others.
  const done = await Promise.allSettled([...notes, ...pads]);
  return done.every((d) => d.status === 'fulfilled');
}
