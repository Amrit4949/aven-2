/* The only two doors between the window and the main process. The window never touches a
   file, the database or the network itself: it calls one of these names, and the main
   process checks the name before it runs anything. The first door is the library; the
   second is everything that is not one of its methods. */

import type { Library, Note, NoteChange, NoteHead, SaveResult } from '../main/library/library';
import type { NoteDoc } from './doc/types';
import type {
  AgentAdded,
  AgentAnswer,
  AgentDoor,
  AgentNews,
  AgentPlan,
  AgentState,
  AgentUndone,
  AgentChange,
  MadeClient,
} from './agent';
import type { AboutState, Licence } from './about';
import type { AiAnswer, AiAsk, AiModels, AiState, KeyResult, OldKeyResult } from './ai';
import type { BackAsk, BackFrom, BackLook, BroughtBack } from './back';
import type { ChooseHow, Chosen, CopyState } from './drive';
import type { ExportDone, ExportWhat } from './export';
import type { Taken, TakeResult, WebPicture } from './files';
import type { ImportAsk, ImportLook, ImportOutcome } from './import/types';
import type { WebKept, WebLook } from './import/web';
import type { PictureWords } from './ocr/words';
import type { PrintDone, PrintOptions, PrintPreview } from './print';
import type { AddResult, BeginResult, KeepResult, LeftRecording } from './voice';
import type { BroughtIn, InkDone, LeaveOut, OldFrom, OldLook } from './old';

export const LIBRARY_CALLS = [
  'list',
  'listIds',
  'searches',
  'saveSearch',
  'removeSearch',
  'readNote',
  'createNote',
  'saveNote',
  'move',
  'moveBack',
  'pin',
  'setPins',
  'trash',
  'restore',
  'trashAgain',
  'trashIfEmpty',
  'duplicate',
  'addTag',
  'removeTag',
  'tagNotes',
  'renameTag',
  'removeTagEverywhere',
  'undoTags',
  'versions',
  'readVersion',
  'restoreVersion',
  'spaces',
  'saveSpace',
  'removeSpace',
  'bringSpaceBack',
  'notebooks',
  'saveNotebook',
  'removeNotebook',
  'bringNotebookBack',
  'order',
  'tags',
  'tasks',
  'addTask',
  'tickTask',
  'saveTask',
  'removeTask',
  'restoreTask',
  'noteTodos',
  'moreTodoNotes',
  'tickTodo',
  'heads',
  'settings',
  'saveSetting',
  'addFile',
  'filesInfo',
  'setVideoFacts',
  'drawingOf',
  'putPictures',
  'appendBlocks',
  'linkChoices',
  'titles',
  'headingNames',
  'linksTo',
  'comments',
  'saveComment',
  'commentDone',
  'savePictureWords',
  'pictureCounts',
] as const;
export type LibraryCall = (typeof LIBRARY_CALLS)[number];
/** The same functions the Library has, each answering later. */
export type LibraryApi = {
  [K in LibraryCall]: (...args: Parameters<Library[K]>) => Promise<Awaited<ReturnType<Library[K]>>>;
};

/** Why something could not be done, in the few ways Aven can say something useful about. */
export const WHYS = ['full', 'damaged', 'locked', 'missing', 'other'] as const;
export type Why = (typeof WHYS)[number];

/** One safety copy. `notes` is null when the copy cannot be opened. */
export interface Copy {
  name: string;
  day: string;
  bytes: number;
  notes: number | null;
}
/** What came of mending a damaged library, in numbers of notes. */
export interface Recovered {
  /** The day of the safety copy that was used; null when there was none. */
  day: string | null;
  fromCopy: number;
  /** Notes that were newer in the damaged library than in the copy, or only there. */
  newer: number;
  /** Known of, but in neither file in a way that could be read. */
  lost: number;
  /** Could not be read in the damaged file, so they are as they were in the copy. */
  asInCopy: number;
  /** 'all' of the damaged file could be read, only 'part', or 'none'; 'gone' when there was no file left. */
  read: 'all' | 'part' | 'none' | 'gone';
}
/** `back` counts the notes brought back from words that could not be saved before the last close,
    `waiting` those that are still kept aside. `mended` is there when a mending was finished at this start. */
export type LibraryState =
  { ok: true; back: number; waiting: number; mended?: Recovered } | { ok: false; why: Why | 'newer'; copies: Copy[] };

export interface AppApi {
  'about.state': () => AboutState;
  /** Numbers, versions and kinds only, put on the clipboard and answered. Only a press calls this. */
  'about.copyFacts': () => Promise<string>;
  'about.licences': () => Promise<Licence[]>;
  'library.state': () => LibraryState;
  'library.copies': () => Copy[];
  'library.copyNow': () => Promise<Copy>;
  'library.recover': (name: string) => Promise<Recovered>;
  'library.openFolder': () => void;
  'copy.list': (name: string, query: string) => NoteHead[];
  'copy.read': (name: string, id: string) => Note;
  'copy.take': (name: string, id: string) => string;
  'copy.close': () => void;
  'note.rescue': (noteId: string, notebookId: string, change: NoteChange) => void;
  'old.find': () => { here: boolean };
  'old.look': (from: OldFrom) => Promise<OldLook>;
  'old.bring': (leave: LeaveOut) => Promise<BroughtIn>;
  'old.stop': () => void;
  'old.leave': () => Promise<void>;
  /** How many old notes have pen marks that wait to be placed. */
  'ink.waiting': () => number;
  /** Places them; with `again` also those that have their place. `open` is the note in the window. */
  'ink.place': (again: boolean, open: string | null) => Promise<InkDone>;
  /** How the Drive copy stands. */
  'drive.state': () => CopyState;
  /** Looks for Google Drive on this computer. Answers its folder; nothing is made or written. */
  'drive.find': () => Promise<string | null>;
  /** Chooses the folder of the copy, and switches it on if that can be. */
  'drive.choose': (how: ChooseHow) => Promise<Chosen>;
  /** Off, or on again in the folder it had. */
  'drive.turn': (on: boolean) => Promise<Chosen>;
  /** Holds every file there against what it should be, and writes those that differ. */
  'drive.again': () => void;
  'drive.open': () => Promise<void>;
  /** The person has read which files someone else had changed. */
  'drive.seen': () => void;
  /** At the first start: whether to ask for a copy in Drive, and whether one was found. */
  'back.offer': () => Promise<{ ask: boolean; found: boolean }>;
  /** Opens a Drive copy and counts what is in it. Nothing is written. */
  'back.look': (from: BackFrom) => Promise<BackLook>;
  /** Null: its list of notebooks cannot be read now, and nothing was written. */
  'back.bring': (ask: BackAsk) => Promise<BroughtBack | null>;
  'back.stop': () => void;
  'back.leave': () => Promise<void>;
  /** Keeps a picture or file that the window has as bytes: a screenshot, a picture in pasted text. */
  'file.add': (bytes: Uint8Array, name: string) => Promise<Taken>;
  /** Asks for files and keeps them; `picture` offers pictures only. */
  'file.pick': (kind: 'picture' | 'file' | 'video') => Promise<TakeResult>;
  /** Opens a copy of a file with the program the computer has for it. */
  'file.open': (id: string, name: string) => Promise<void>;
  /** Asks where, and writes a copy there. False: nothing was written. */
  'file.save': (id: string, name: string) => Promise<boolean>;
  /** Asks where, and writes these bytes there: a drawing box saved as a picture. False: nothing was written. */
  'file.export': (bytes: Uint8Array, name: string) => Promise<boolean>;
  /** Puts a picture, as PNG, and its HTML on the clipboard. */
  'clip.picture': (png: Uint8Array, html: string) => Promise<void>;
  /** Pastes what is on the clipboard at the caret, as Ctrl+V does. */
  'clip.paste': () => void;
  /** Gets one picture from a web address and keeps it. Only a press of the person calls this. */
  'web.picture': (url: string, atLeast: number) => Promise<WebPicture>;
  /** The words in a picture, read now if they were not yet. */
  'picture.words': (id: string) => Promise<PictureWords>;
  /** Whether a key is kept and whether this computer can lock one. The key itself is never told. */
  'ai.state': () => Promise<AiState>;
  'ai.keep': (key: string) => Promise<KeyResult>;
  'ai.forget': () => Promise<void>;
  /** Takes the key the old Aven kept, reading its folder. */
  'ai.old': () => Promise<OldKeyResult>;
  /** Asks Google for its list of models. */
  'ai.models': () => Promise<AiModels>;
  /** Sends one question to Google. Pieces of the answer come as news. Only a press of the person calls this. */
  'ai.ask': (ask: AiAsk) => Promise<AiAnswer>;
  'ai.stop': (id: string) => void;
  /** Before the microphone is opened: the only time it may be. */
  'voice.begin': (noteId: string, notebookId: string, name: string) => Promise<BeginResult>;
  /** The next piece of the sound. */
  'voice.add': (id: string, bytes: Uint8Array) => Promise<AddResult>;
  /** The recording is over: the microphone is closed to Aven again. */
  'voice.end': (id: string, seconds: number) => Promise<void>;
  /** Puts the sound into the library. */
  'voice.keep': (id: string) => Promise<KeepResult>;
  /** It stands in its note, or was thrown away: what was kept aside goes. */
  'voice.done': (id: string) => Promise<void>;
  /** Recordings that were not finished. */
  'voice.left': () => Promise<LeftRecording[]>;
  /** The first of these notes as they would be printed. Nothing is written. */
  'print.preview': (noteIds: string[], options: PrintOptions) => Promise<PrintPreview>;
  /** Asks where, and writes a PDF of these notes there, never over a file. */
  'print.pdf': (noteIds: string[], options: PrintOptions) => Promise<PrintDone>;
  /** The system's dialog for a printer. */
  'print.paper': (noteIds: string[], options: PrintOptions) => Promise<PrintDone>;
  'print.stop': () => void;
  /** Asks for a folder, and writes notes there as Markdown, with their pictures and files. */
  'export.markdown': (what: ExportWhat) => Promise<ExportDone>;
  /** Asks for a folder, and writes all notes there as the Drive copy has them, so that "Bring back" takes them. */
  'export.everything': () => Promise<ExportDone>;
  'export.stop': () => void;
  /** Asks for files or a folder to bring in. False: nothing was chosen. */
  'import.pick': (kind: 'files' | 'folder') => Promise<boolean>;
  /** Whether files wait to be brought in: dropped, or given by Windows. */
  'import.waiting': () => boolean;
  /** What would come in from them. Nothing is written. Null: nothing is chosen. */
  'import.look': () => Promise<ImportLook | null>;
  /** Brings them in. It only adds, and the files are only read. */
  'import.bring': (ask: ImportAsk) => Promise<ImportOutcome>;
  'import.stop': () => void;
  'import.leave': () => void;
  /** Fetches the page at this address and shows what would be kept. Only a press of the person calls this. */
  'web.read': (address: string) => Promise<WebLook>;
  /** Keeps it as a note: its pictures are fetched and kept with it. */
  'web.keep': (id: string, into: { id: string } | { name: string }) => Promise<WebKept>;
  'web.stop': () => void;
  /** AI apps: the switches and the apps that have come. */
  'agent.state': () => AgentState;
  'agent.turn': (door: AgentDoor, on: boolean) => Promise<AgentState>;
  /** "Go online" (true) or "Go offline": the online door's address. Only a press calls this. */
  'agent.go': (on: boolean) => Promise<AgentState>;
  /** Shows the code for one app that asks to be let in; `said`: why none shows. */
  'agent.showCode': (ref: string) => Promise<{ state: AgentState; said: string | null }>;
  /** An id and secret for one app that cannot register itself, shown once. */
  'agent.makeClient': (name: string) => MadeClient | null;
  'agent.removeClient': (id: string) => AgentState;
  /** Whether online apps may make Aven fetch a picture from a web address. */
  'agent.fetch': (on: boolean) => AgentState;
  'agent.startWithWindows': (on: boolean) => AgentState;
  /** Opens Tailscale's page about what keeps the door from going online. Only a press calls this. */
  'agent.help': () => void;
  /** Puts Aven's extension file into Downloads and opens it, for Claude's desktop app. Only a press calls this. */
  'agent.add': () => Promise<AgentAdded>;
  /** The lines another app on this computer needs to reach Aven. */
  'agent.other': () => string;
  /** A stopped app may go on. */
  'agent.letOn': (appId: string) => AgentState;
  'agent.readOnly': (appId: string, on: boolean) => AgentState;
  'agent.disconnect': (appId: string) => AgentState;
  /** "What AI apps did", the newest first, from `offset`. */
  'agent.log': (offset: number) => { changes: AgentChange[]; more: boolean };
  'agent.undo': (changeId: string) => Promise<AgentUndone>;
  /** Takes back that change and every later one of the same app. */
  'agent.undoSince': (changeId: string) => Promise<AgentUndone>;
  /** The window listens: an app's change may come through it. */
  'agent.ready': () => void;
  /** The window does not make the change of this token itself. */
  'agent.answer': (token: string, how: AgentAnswer) => void;
  /** What has to be done in the editor, planned against the library as it now is. Null: it cannot be done. */
  'agent.plan': (token: string) => AgentPlan | null;
  /** The editor holds the change: it is written, with the editor's words. Null: save them as typed words. */
  'agent.commit': (token: string, doc?: NoteDoc) => SaveResult | null;
  'agent.shown': (token: string) => void;
}
export const APP_CALLS = [
  'about.state',
  'about.copyFacts',
  'about.licences',
  'library.state',
  'library.copies',
  'library.copyNow',
  'library.recover',
  'library.openFolder',
  'copy.list',
  'copy.read',
  'copy.take',
  'copy.close',
  'note.rescue',
  'old.find',
  'old.look',
  'old.bring',
  'old.stop',
  'old.leave',
  'ink.waiting',
  'ink.place',
  'drive.state',
  'drive.find',
  'drive.choose',
  'drive.turn',
  'drive.again',
  'drive.open',
  'drive.seen',
  'back.offer',
  'back.look',
  'back.bring',
  'back.stop',
  'back.leave',
  'file.add',
  'file.pick',
  'file.open',
  'file.save',
  'file.export',
  'clip.picture',
  'clip.paste',
  'web.picture',
  'picture.words',
  'ai.state',
  'ai.keep',
  'ai.forget',
  'ai.old',
  'ai.models',
  'ai.ask',
  'ai.stop',
  'voice.begin',
  'voice.add',
  'voice.end',
  'voice.keep',
  'voice.done',
  'voice.left',
  'print.preview',
  'print.pdf',
  'print.paper',
  'print.stop',
  'export.markdown',
  'export.everything',
  'export.stop',
  'import.pick',
  'import.waiting',
  'import.look',
  'import.bring',
  'import.stop',
  'import.leave',
  'web.read',
  'web.keep',
  'web.stop',
  'agent.state',
  'agent.turn',
  'agent.add',
  'agent.other',
  'agent.letOn',
  'agent.readOnly',
  'agent.disconnect',
  'agent.log',
  'agent.undo',
  'agent.undoSince',
  'agent.go',
  'agent.showCode',
  'agent.makeClient',
  'agent.removeClient',
  'agent.fetch',
  'agent.startWithWindows',
  'agent.help',
  'agent.ready',
  'agent.answer',
  'agent.plan',
  'agent.commit',
  'agent.shown',
] as const satisfies readonly (keyof AppApi)[];
export type AppCall = keyof AppApi;

/** What the window answers when it is about to close: every word is saved; some are not, but are kept
    aside for the next start; or some are in the window only. */
export type Flushed = 'saved' | 'kept' | 'lost';

/** What the main process has to tell by itself. */
export type News =
  | { about: 'trouble'; text: string }
  /** `ink`: these are notes whose pen marks are placed. */
  | { about: 'old'; done: number; total: number; ink?: boolean }
  /** Bringing notes back from the Drive copy. */
  | { about: 'back'; done: number; total: number }
  /** The next piece of the helper's answer to the question `id`. */
  | { about: 'ai'; id: string; text: string }
  /** How many notes are on the pages so far. Then they are made into pages, which tells nothing. */
  | { about: 'print'; done: number; total: number }
  /** How far looking at files or bringing them in has got, in bytes of what was chosen. */
  | { about: 'import'; phase: 'look' | 'bring'; done: number; total: number; notes: number }
  /** How many pictures of a web page that is being kept have been fetched. */
  | { about: 'web'; done: number; total: number }
  /** Windows gave Aven files to bring in. */
  | { about: 'opened' }
  /** How many notes an export has written. */
  | { about: 'export'; done: number; total: number }
  /** A change or a note an AI app asks for. */
  | AgentNews
  /** The computer is going to sleep. */
  | { about: 'voice'; what: 'suspend' };

export type Theme = 'light' | 'paper' | 'dark';
export interface AvenBridge {
  call: (name: LibraryCall, args: unknown[]) => Promise<unknown>;
  ask: (name: AppCall, args: unknown[]) => Promise<unknown>;
  onNews: (hear: (news: News) => void) => void;
  /** The window is about to close: save now, then answer how that went. */
  onFlush: (save: () => Promise<Flushed>) => void;
  setTheme: (theme: Theme) => void;
  /** The size of everything in the window: 1 is normal. */
  setScale: (scale: number) => void;
  platform: string;
  /** Keeps files that were dropped or pasted from the computer. Their places on the disk are read by the
      bridge and go to the main process; the window never sees them. A file with none is answered as null. */
  takeFiles: (files: File[]) => Promise<TakeResult & { without: number[] }>;
  /** Offers files that were dropped to be brought in as notes of their own. False: none has a place on the disk. */
  bringFiles: (files: File[]) => Promise<boolean>;
}
declare global {
  interface Window {
    aven: AvenBridge;
  }
}
