/* What the window and the main process tell each other about AI apps: the Settings group, "What AI apps did", and the
   change of a note that is open in the window. */

import type { NoteDoc } from './doc/types';

/** `here`: an app on this computer (Claude's desktop app and others). `online`: through the owner's own address. */
export type AgentDoor = 'here' | 'online';

export interface AgentApp {
  id: string;
  door: AgentDoor;
  /** Given by the app itself: text from outside, shown as text only. */
  name: string;
  lastAt: number;
  /** Online apps: the site it sent the owner back to when it was let in. */
  site: string | null;
  /** Online apps: may only read. */
  readOnly: boolean;
  /** Stopped for having changed too many notes, until the owner lets it go on. */
  stopped: boolean;
}

export interface AgentState {
  here: boolean;
  online: boolean;
  apps: AgentApp[];
  web: WebDoor;
}

/** The online door. `off`: its switch is off, and nothing listens. `offline`: it listens on this computer only.
    `online`: the owner's address reaches it through Tailscale Funnel. */
export type WebStatus = 'off' | 'offline' | 'connecting' | 'online';

/** What Aven says of the address an app would send the owner back to.
    `own`: the address Aven knows for the app it calls itself. `compare`: a site that app is said to use, to be compared
    with what the app shows. `foreign`: it calls itself, or looks like, an app whose address is another.
    `here`: a program on the computer where the page is open. `unknown`: an app Aven knows nothing of. */
export interface AddressSays {
  kind: 'own' | 'compare' | 'foreign' | 'here' | 'unknown';
  app: 'Claude' | 'Gemini' | null;
}

/** The same words on the page and in Aven. */
export function saysWords({ kind, app }: AddressSays): string {
  if (kind === 'own') return `This is ${app}’s own address.`;
  if (kind === 'compare')
    return `This is Google’s site, which ${app} is said to use. Compare the whole address with the one ${app} shows you under “Additional settings”: they must be the same to the last letter.`;
  if (kind === 'foreign')
    return `Careful: this looks like ${app ?? 'another app'}, but it is not an address that Aven knows as ${app ? `${app}’s` : 'its own'}. If a link or a message brought you here, do not let it in.`;
  if (kind === 'here') return 'This is a program on the computer where the page is open. Let it in only if you are using that program now.'; // prettier-ignore
  return 'Aven does not know this app. Let it in only if you know this site.';
}
/** The right address alone is no proof: a stranger can start this from an account of their own. */
export const STARTED = 'Let it in only if you started this yourself, just now, in the app. Never from a link somebody sent you.'; // prettier-ignore

/** An app that asks to be let in, on a page that is open somewhere. `address` is where it sends the owner back, whole;
    `mark` stands on that page too, so that the owner picks the right one. */
export interface WaitingApp {
  ref: string;
  name: string;
  address: string;
  /** The site of that address, by itself. */
  site: string;
  /** What Aven knows of it. */
  says: AddressSays;
  mark: string;
  /** The site the app's description lies on, if it is named by one. */
  from: string | null;
  /** Its description is to be fetched from this web address once the owner asks for its code. */
  fetches: string | null;
}

export interface WebDoor {
  status: WebStatus;
  /** The address to paste into an app, while online. */
  address: string | null;
  /** Why it is not online, in plain words, and Tailscale's page about it. */
  trouble: string | null;
  link: string | null;
  /** The door's address on this computer alone, while it listens and is not online. */
  local: string | null;
  waiting: WaitingApp[];
  /** The site by which the last request called itself that was turned away for it. */
  turnedAway: { site: string; at: number } | null;
  /** The code that shows for one of them now. `dead`: it was typed wrong too often. */
  code: { ref: string; code: string; until: number; dead: boolean } | null;
  /** Online apps may make Aven fetch a picture from a web address. */
  fetch: boolean;
  startWithWindows: boolean;
  /** Ids and secrets made for apps that cannot register themselves, not yet used. */
  made: { id: string; name: string }[];
}

/** An id and secret for one app, shown once. */
export interface MadeClient {
  id: string;
  secret: string;
}

export interface AgentChange {
  id: string;
  at: number;
  app: string;
  /** It came online. */
  online: boolean;
  /** The note it changed, and its name now. */
  noteId: string | null;
  note: string | null;
  what: string;
  undone: boolean;
}

/** What became of "Add to Claude's desktop app": the file's name in Downloads, and whether something opened it. */
export interface AgentAdded {
  ok: boolean;
  name?: string;
  opened?: boolean;
  said?: string;
}

/** What became of the owner's "Undo". */
export interface AgentUndone {
  ok: boolean;
  /** Why not, or what stayed as it is. */
  said?: string;
}

/** A change of the open note, as the window must make it. */
export type AgentPlan = { kind: 'text'; rev: number; base: NoteDoc; next: NoteDoc; title?: string } | { kind: 'other' };

/** The window's answer when it does not make the change itself: the note is not held there; the owner is writing in
    it; or its words are not saved. */
export type AgentAnswer = 'free' | 'busy' | 'unsaved';

export type AgentNews =
  /** A change of a note is wanted; `token` names it. */
  | { about: 'agent'; ask: 'change'; token: string; noteId: string }
  | { about: 'agent'; ask: 'show'; token: string; noteId: string }
  /** Notes were changed past the window. */
  | { about: 'agent'; ask: 'changed'; noteIds: string[] }
  /** The online door: an app asks to be let in, or how it stands has changed. */
  | { about: 'agent'; ask: 'web' };

export const AGENT_OFF = "AI apps are off in Aven's Settings";
