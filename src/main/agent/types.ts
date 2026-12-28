/* One action an AI app can ask for, and what it needs of Aven. Both doors (session 2 and 3 of phase 13b) call the same
   list as it is. */

import type { AgentDoor } from '../../shared/agent';
import type { NoteDoc } from '../../shared/doc/types';
import type { Library } from '../library/library';
import type { Schema } from './check';

/** Why an action was not done, in words that may go to the app: never a path, a setting or an error's text. */
export class Refusal extends Error {}

/** What goes back to the app. `picture` is sent as a picture of its own. */
export interface Answer {
  result: Record<string, unknown>;
  picture?: { mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; data: string };
}

export type Input = Record<string, unknown>;

/** Who is asking. On this computer an app is only the name it gives; online it is its sign-in, so that two apps of one
    name stay two. */
export interface Who {
  door: AgentDoor;
  name: string;
  signin?: string;
}

export interface Action {
  name: string;
  /** For the app: what it does, an example, and what it may not do. */
  words: string;
  input: Schema;
  /** It only reads. */
  reads: boolean;
  /** It may take something away or write over it; all of it can be taken back. */
  destroys: boolean;
  run: (who: Who, input: Input) => Promise<Answer>;
}

/** A change of one note, planned against the library as it is now. A change of words is made in the open note first
    (by the window), so what is written may hold what was typed meanwhile. */
export type Plan =
  | {
      kind: 'text';
      rev: number;
      /** The note's words as the library holds them, and as they are to be. */
      base: NoteDoc;
      next: NoteDoc;
      title?: string;
      commit: (doc: NoteDoc) => Outcome;
    }
  | { kind: 'other'; commit: () => Outcome };

export interface Outcome {
  result: Record<string, unknown>;
  rev?: number;
  updatedAt?: number;
}

export interface Deps {
  library: () => Library;
  /** Makes a change of a note, through the window where the note is open. `trash`: it goes into the trash. */
  change: (who: Who, noteId: string, plan: () => Plan, trash?: boolean) => Promise<Record<string, unknown>>;
  /** Before a note is made: the brake counts those too. */
  mayMake: (who: Who) => void;
  /** Why an online app may not put pictures from these web addresses into a note; null: it may, or there are none. */
  noWebPictures: (who: Who, addresses: string[]) => string | null;
  /** After a write that is no change of one note's own. */
  wrote: (noteId: string | null) => void;
  /** Shows a note in Aven's window. */
  show: (noteId: string) => Promise<void>;
  /** Keeps a picture in the library; answers its id. */
  keepPicture: (bytes: Uint8Array, name: string, from?: string) => Promise<string>;
  /** Gets a picture from the web, by the rules of bringing in a web page. `httpsOnly`: asked for by an online app. */
  fetchPicture: (url: string, httpsOnly: boolean) => Promise<{ bytes: Uint8Array; url: string }>;
  /** The folders a picture may be taken from. */
  folders: () => string[];
  /** A picture of a note, at most 1600 px. */
  shrink: (
    fileId: string,
    mime: string,
    file: string,
    width: number | null,
    height: number | null,
  ) => Promise<Answer['picture'] | null>;
}
