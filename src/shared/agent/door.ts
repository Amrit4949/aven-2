/* What Aven and the small server that an AI app on this computer runs agree on: the two files in Aven's data folder,
   and what goes over the pipe between them. The server is bundled apart from Aven, so it may stay as it was when the
   app that runs it was given it: DOOR_VERSION says which it is. */

import { AGENT_OFF } from '../agent';

/** Raised whenever the pipe, the names of the actions or what they take change: an older server is then asked to be
    added again (a test holds the actions against it). */
export const DOOR_VERSION = 2;

/** The small file Aven writes at each start, each switch and when it closes, and the file of the secret, there only
    while the door is open. Both in the data folder. */
export const DOOR_FILE = 'ai-door.json';
export const SECRET_FILE = 'ai-key';
/** The secret of the first door, whose server sent it over the pipe. It finds none any more, and so sends nothing. */
export const OLD_SECRET_FILE = 'ai-secret';
export const SECRET_BYTES = 32;
/** The name of Aven's data folder, under the system's folder for those (`%APPDATA%` on Windows). */
export const DATA_NAME = 'Aven 2';

/** The most the pipe takes: one request, and one answer. */
export const REQUEST_MOST = 1024 * 1024;
export const ANSWER_MOST = 16 * 1024 * 1024;

export interface DoorFile {
  door: number;
  /** "On this computer" is switched on. */
  on: boolean;
  /** Aven itself, to start it: the program, and what it is started with. */
  program: string;
  args: string[];
  /** Empty while nothing listens: a name that Aven has let go of may be another program's now. */
  pipe: string;
}

/* One call: both show that they know the secret (`proof.ts`), then the request as one line of JSON. One line comes
   back. */
export interface DoorRequest {
  door: number;
  app: string;
  name: string;
  input: unknown;
}

export type DoorAnswer =
  { ok: true; result: Record<string, unknown>; picture?: { mime: string; data: string } } | { ok: false; said: string };

/** What an app is told when a call does not reach an action. */
export const SAID = {
  off: AGENT_OFF,
  old: "Add Aven to Claude's desktop app again, from Aven's Settings",
  newer: 'This Aven is older than its extension: install the newest Aven.',
  notFound: 'Aven cannot be found on this computer. If it was removed, take the Aven extension out of this app too.',
  notStarted: 'Aven did not start in time. Open Aven, then try again.',
  refused: 'Aven did not answer. Read the note again before trying once more.',
  large: 'That is too much to send at once (1 MB at most). Give a picture as a web address ("url") or a file ("file").',
  largeAnswer: 'That answer is too large to be sent. Ask for less at once.',
  failed: 'Aven could not do that just now.',
};
