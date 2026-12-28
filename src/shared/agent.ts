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
  /** Online apps: may only read. */
  readOnly: boolean;
  /** Stopped for having changed too many notes, until the owner lets it go on. */
  stopped: boolean;
}

export interface AgentState {
  here: boolean;
  online: boolean;
  apps: AgentApp[];
}

export interface AgentChange {
  id: string;
  at: number;
  app: string;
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
  | { about: 'agent'; ask: 'changed'; noteIds: string[] };

export const AGENT_OFF = "AI apps are off in Aven's Settings";
