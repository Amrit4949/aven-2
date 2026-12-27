/* Records from the microphone. Each second of sound goes to the main process, which puts it on the disk; the
   window keeps none of it. One recording at a time, for one note, also while another note is open. */

import { create } from 'zustand';
import { recordAtKey, recordingNow, type RecordAt } from '../../editor/plugins/recordAt';
import { BITS, RECORDING_TYPE, type LeftRecording } from '../../shared/voice';
import { open } from '../note/held';
import { closing, keptOpen, sleeping, useApp } from '../state/app';
import { ask } from '../state/ask';
import { library } from '../state/library';
import { shown } from '../state/shown';
import { caretPlace, putRecording } from './put';

export type Phase = 'idle' | 'starting' | 'recording' | 'paused' | 'saving';
/** A recording that is kept and could not be put into its note yet. */
interface Waiting {
  id: string;
  was: RecordAt | null;
}
interface VoiceState {
  phase: Phase;
  noteId: string | null;
  title: string;
  seconds: number;
  /** How loud, from 0 to 1. */
  level: number;
  /** Windows says no, and the recording runs all the same: the strip says where to look. */
  shut: boolean;
  /** What happened, until it is closed. */
  said: string[];
  waiting: Waiting[];
}
export const useVoice = create<VoiceState>(() => ({
  phase: 'idle',
  noteId: null,
  title: '',
  seconds: 0,
  level: 0,
  shut: false,
  said: [],
  waiting: [],
}));
const set = useVoice.setState;
const say = (line: string) => set((s) => ({ said: [...s.said.filter((x) => x !== line), line] }));
export const closeSaid = (line: string) => set((s) => ({ said: s.said.filter((x) => x !== line) }));

export type Why = 'stop' | 'close' | 'sleep' | 'microphone' | 'full' | 'failed';
const HAPPENED: Record<Exclude<Why, 'stop' | 'close'>, string> = {
  sleep: 'The computer went to sleep. The recording was stopped then.',
  microphone: 'The microphone was taken away. The recording was stopped then.',
  full: 'The disk is full, so the recording was stopped.',
  failed: 'The recording stopped by itself.',
};
const ALLOW = 'Windows Settings, Privacy, Microphone';
export const DENIED = `Windows does not let Aven use the microphone. Allow it for desktop apps in ${ALLOW}.`;
export const PERHAPS_SHUT = `Windows says that it may keep the microphone shut. If the level does not move, see ${ALLOW}.`;
const NO_MICROPHONE: Record<string, string> = {
  NotFoundError: 'No microphone was found.',
  NotAllowedError: DENIED,
  SecurityError: DENIED,
  NotReadableError: `The microphone could not be opened. Another program may hold it, or see ${ALLOW}.`,
};

/** The recording that runs now. */
let now: {
  id: string;
  noteId: string;
  stream: MediaStream;
  recorder: MediaRecorder;
  sound: AudioContext;
  timer: number;
  /** Milliseconds recorded before the last start or resume, and when that was. */
  before: number;
  since: number | null;
  /** Every piece waits for the one before it. */
  sent: Promise<unknown>;
  /** The recorder has ended and given its last piece. */
  over: Promise<void>;
  was: RecordAt | null;
} | null = null;
/** What is on its way, so that closing can wait for it. */
let starting: Promise<void> = Promise.resolve();
let stopping: Promise<void> = Promise.resolve();

const elapsed = () => (now ? now.before + (now.since === null ? 0 : performance.now() - now.since) : 0);

const nameFor = (at: Date) =>
  `Recording, ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; // prettier-ignore

async function titleOf(noteId: string): Promise<{ title: string; trashed: boolean }> {
  const [head] = await library.heads([noteId]).catch(() => []);
  return { title: head?.title.trim() || head?.firstLine || 'Untitled', trashed: head?.trashedAt != null };
}

/** Lets the microphone go: with no live track Windows takes its sign away. */
function release(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.onended = null;
    track.stop();
  }
}

function idle(): void {
  now = null;
  recordingNow.on = false;
  keptOpen.note = null;
  set({ phase: 'idle', noteId: null, level: 0, seconds: 0, shut: false });
}

export function start(): Promise<void> {
  if (useVoice.getState().phase !== 'idle') return starting;
  starting = begin().catch(() => {
    idle();
    say('The recording could not be started.');
  });
  return starting;
}

async function begin(): Promise<void> {
  const { editor } = open;
  const note = shown.note;
  if (!editor || !note || open.id !== note.id || !open.saver || !editor.isEditable) return;
  recordingNow.on = true;
  keptOpen.note = note.id;
  set({ phase: 'starting', noteId: note.id, seconds: 0, level: 0 });
  editor.view.dispatch(editor.state.tr.setMeta(recordAtKey, { at: caretPlace(editor) }));
  const was = recordAtKey.getState(editor.state) ?? null;
  // A new note is written first, so that the recording has a note to belong to.
  if (open.saver.rev === 0) {
    open.saver.change({});
    await open.saver.flush();
  }
  const begun = await ask('voice.begin', note.id, note.notebookId, nameFor(new Date()));
  if (!begun.ok) {
    idle();
    if (begun.why === 'full') say('The disk is full: no recording was started.');
    else say('The recording could not be started.');
    return;
  }
  let stream: MediaStream | null = null;
  let sound: AudioContext | null = null;
  let timer = 0;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream, {
      mimeType: `${RECORDING_TYPE};codecs=opus`,
      audioBitsPerSecond: BITS,
    });
    sound = new AudioContext();
    const meter = sound.createAnalyser();
    meter.fftSize = 512;
    sound.createMediaStreamSource(stream).connect(meter);
    const wave = new Float32Array(meter.fftSize);
    let ticks = 0;
    timer = window.setInterval(() => {
      meter.getFloatTimeDomainData(wave);
      const loud = Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
      set({ level: now?.since === null ? 0 : Math.min(1, Math.sqrt(loud) * 1.6), seconds: elapsed() / 1000 });
      // The name of the note may be typed while it is recorded for.
      if (ticks++ % 10 === 0) void titleOf(note.id).then(({ title }) => set({ title }));
    }, 150);
    const over = new Promise<void>((done) => {
      recorder.addEventListener('stop', () => done(), { once: true });
    });
    now = {
      id: begun.id,
      noteId: note.id,
      stream,
      recorder,
      sound,
      timer,
      before: 0,
      since: performance.now(),
      sent: Promise.resolve(),
      over,
      was,
    };
    recorder.ondataavailable = (e) => piece(begun.id, e.data);
    recorder.onerror = () => void stop('failed');
    // Pulled out, or taken by Windows.
    const [track] = stream.getAudioTracks();
    if (track) track.onended = () => void stop('microphone');
    // However it ended: a strip whose time runs on while nothing is recorded would lose a whole class.
    void over.then(() => {
      if (now?.id === begun.id) void stop(track?.readyState === 'ended' ? 'microphone' : 'failed');
    });
    recorder.start(1000);
    set({ phase: 'recording', shut: begun.shut });
  } catch (e) {
    clearInterval(timer);
    void sound?.close().catch(() => undefined);
    if (stream) release(stream);
    await ask('voice.end', begun.id, 0);
    await ask('voice.done', begun.id);
    idle();
    const failed = NO_MICROPHONE[(e as Error).name] ?? 'The recording could not be started.';
    say(begun.shut && !failed.includes(ALLOW) ? `${failed} ${DENIED}` : failed);
  }
}

function piece(id: string, data: Blob): void {
  if (now?.id !== id || !data.size) return;
  now.sent = now.sent.then(async () => {
    const bytes = new Uint8Array(await data.arrayBuffer());
    const answer = await ask('voice.add', id, bytes).catch(() => 'failed' as const);
    // Not waited for: stopping waits for this very chain.
    if (answer !== 'ok') void stop(answer);
  });
}

export function pause(): void {
  if (now?.recorder.state !== 'recording') return;
  now.recorder.pause();
  now.before = elapsed();
  now.since = null;
  set({ phase: 'paused', level: 0 });
}

export function resume(): void {
  if (now?.recorder.state !== 'paused') return;
  now.recorder.resume();
  now.since = performance.now();
  set({ phase: 'recording' });
}

/** The recorder gives its last piece and ends; then the microphone is let go. */
async function halt(running: NonNullable<typeof now>): Promise<void> {
  clearInterval(running.timer);
  // One that ended by itself may still have its last piece to give.
  if (running.recorder.state !== 'inactive') running.recorder.stop();
  await Promise.race([running.over, new Promise((done) => setTimeout(done, 2000))]);
  release(running.stream);
  void running.sound.close().catch(() => undefined);
  await running.sent;
}

export function stop(why: Why = 'stop'): Promise<void> {
  const running = now;
  const { phase } = useVoice.getState();
  if (!running || (phase !== 'recording' && phase !== 'paused')) return stopping;
  set({ phase: 'saving', level: 0 });
  stopping = (async () => {
    const seconds = elapsed() / 1000;
    const { editor } = open;
    const was = (open.id === running.noteId && editor && recordAtKey.getState(editor.state)) || running.was;
    await halt(running);
    await ask('voice.end', running.id, seconds);
    await finish(running.id, was, why === 'stop' || why === 'close' ? null : HAPPENED[why]);
  })()
    .catch(() => say('The recording could not be finished. It is kept, and comes back when Aven next starts.'))
    .finally(idle);
  return stopping;
}

export async function throwAway(): Promise<void> {
  const running = now;
  if (!running) return;
  set({ phase: 'saving', level: 0 });
  running.recorder.ondataavailable = null;
  stopping = halt(running)
    .then(() => ask('voice.end', running.id, 0))
    .then(() => ask('voice.done', running.id))
    .finally(idle);
  await stopping;
}

/** Keeps the sound in the library and puts it into its note. What was kept aside goes only after that. */
async function finish(id: string, was: RecordAt | null, happened: string | null): Promise<void> {
  set((s) => ({ waiting: s.waiting.filter((w) => w.id !== id) }));
  const later = () => set((s) => ({ waiting: [...s.waiting, { id, was }] }));
  const kept = await ask('voice.keep', id);
  if (!kept.ok) {
    if (kept.why === 'empty') return say([happened, 'Nothing had been recorded yet.'].filter(Boolean).join(' '));
    later();
    const room = kept.why === 'full' ? ' once there is room on the disk' : '';
    return say(`${happened ?? ''} What was recorded is kept, and goes into its note${room}.`.trim());
  }
  if (!(await putRecording(kept.recording, was))) {
    later();
    return say(`${happened ?? ''} What was recorded is kept. It could not be written into its note yet.`.trim());
  }
  await ask('voice.done', id);
  if (happened) say(`${happened} What was recorded is kept in the note “${(await titleOf(kept.recording.noteId)).title}”.`); // prettier-ignore
  else if (useApp.getState().spot.noteId !== kept.recording.noteId)
    useApp.getState().set({ toast: { text: `The recording is in the note “${(await titleOf(kept.recording.noteId)).title}”` } }); // prettier-ignore
}

export async function tryAgain(): Promise<void> {
  const { waiting } = useVoice.getState();
  set({ said: [] });
  for (const w of waiting) await finish(w.id, w.was, null);
}

/** At the start: what was not finished goes into its note, and is told. */
export async function finishLeft(): Promise<void> {
  const left = await ask('voice.left').catch((): LeftRecording[] => []);
  for (const rec of left) {
    const day = new Date(rec.startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const kept = await ask('voice.keep', rec.id);
    if (kept.ok && (await putRecording(kept.recording, null))) {
      await ask('voice.done', rec.id);
      const { title, trashed } = await titleOf(kept.recording.noteId);
      say(`A recording of ${day} was not finished. It is kept in the note “${title}”${trashed ? ', which is in the trash' : ''}.`); // prettier-ignore
    } else if (kept.ok || kept.why !== 'empty') {
      set((s) => ({ waiting: [...s.waiting, { id: rec.id, was: null }] }));
      say(`A recording of ${day} was not finished. It is kept, and could not be written into its note yet.`);
    }
  }
}

// Closing the window stops the recording and keeps it.
closing.add(async () => {
  await starting;
  await stop('close');
  await stopping;
});
sleeping.add(() => void starting.then(() => stop('sleep')));
