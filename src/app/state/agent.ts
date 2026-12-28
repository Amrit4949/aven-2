/* An AI app's change of a note that stands in the editor. What the owner typed is saved first; the change waits until
   the owner has not typed in that note for two seconds (and is refused after 20 s); then it goes into the editor as
   one step, which Ctrl+Z takes back, and is written in the saver's turn, so that no letter typed meanwhile is lost. A
   note that the editor does not hold is written by the main process at once. */

import { closeHistory } from '@tiptap/pm/history';
import { AGENT, applyChange } from '../../editor/agentApply';
import type { AgentAnswer, AgentNews } from '../../shared/agent';
import type { NoteDoc } from '../../shared/doc/types';
import { inSight, open, opened } from '../note/held';
import { useApp } from './app';
import { ask } from './ask';
import { holder } from './savers';

const QUIET = 2000;
const PATIENCE = 20_000;

let typedInNote = -QUIET;
let typedAnywhere = -QUIET;
let composing = false;
let pressing = false;

const inNote = (target: EventTarget | null) => target instanceof Element && target.closest('.note-view') !== null;

/** Listens for the owner's typing, everywhere in the window, from the start. */
export function watchOwner(): void {
  const typed = (e: Event) => {
    typedAnywhere = performance.now();
    if (inNote(e.target)) typedInNote = typedAnywhere;
  };
  for (const type of ['keydown', 'input', 'compositionupdate', 'compositionend', 'paste', 'cut', 'drop'])
    document.addEventListener(type, typed, true);
  document.addEventListener('compositionstart', () => (composing = true), true);
  document.addEventListener('compositionend', () => (composing = false), true);
  // A pen that is drawing, or a picture being dragged larger, is writing too.
  document.addEventListener('pointerdown', (e) => (pressing = inNote(e.target)), true);
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => (pressing = false), true);
}

/** The editor changed words of its own accord: a pen stroke, a press in the toolbar. */
export function ownerChanged(): void {
  typedInNote = performance.now();
}

const writing = () => composing || pressing || Boolean(open.editor?.view.composing) || performance.now() - typedInNote < QUIET; // prettier-ignore
const busyAnywhere = () => composing || pressing || performance.now() - typedAnywhere < QUIET;
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

const titled = new Set<(noteId: string, title: string) => void>();
/** Told when an app gives the open note another title. */
export function onAgentTitle(hear: (noteId: string, title: string) => void): () => void {
  titled.add(hear);
  return () => titled.delete(hear);
}

async function change(token: string, noteId: string): Promise<void> {
  const answer = (how: AgentAnswer) => ask('agent.answer', token, how);
  const until = performance.now() + PATIENCE;
  for (;;) {
    if (performance.now() > until || !(await opened(noteId))) return answer('busy');
    const { editor, saver } = open;
    // Not in the editor, or in the trash there, where nothing is written.
    if (!editor || open.id !== noteId || !saver) return answer(holder(noteId) ? 'unsaved' : 'free');
    if (writing()) {
      await rest(100);
      continue;
    }
    if (!(await saver.flush())) return answer('unsaved');
    if (open.id !== noteId || open.saver !== saver || writing()) continue;
    const before = editor.state.doc;
    const plan = await ask('agent.plan', token);
    // The app has been told why not.
    if (!plan) return;
    // Typed meanwhile: saved first, and the change planned again.
    if (open.id !== noteId || open.saver !== saver || editor.state.doc !== before || !saver.clean || writing())
      continue;
    if (plan.kind === 'other') {
      try {
        await ask('agent.commit', token);
      } catch {
        return answer('unsaved');
      }
      useApp.getState().touch();
      return;
    }
    const step = saver.rev === plan.rev ? applyChange(editor.state, plan.base, plan.next) : null;
    if (!step) {
      // The editor holds other words than the library: read anew, then once more.
      useApp.getState().reopen();
      await rest(300);
      continue;
    }
    if (step.docChanged) {
      editor.view.dispatch(step);
      // The next letter typed is a step of its own.
      editor.view.dispatch(closeHistory(editor.state.tr).setMeta(AGENT, true));
    }
    // On another page: the note is shown next with the editor as it is, so that Ctrl+Z takes this step back there.
    if (!inSight(noteId)) open.ticked = true;
    if (plan.title !== undefined) for (const hear of titled) hear(noteId, plan.title);
    const doc = editor.getJSON() as NoteDoc;
    await saver.through({ doc }, (held) => ask('agent.commit', token, held.doc));
    void useApp.getState().freshen(noteId);
    useApp.getState().touch();
    return;
  }
}

/** Shows a note, once the owner is not typing anywhere. */
async function show(token: string, noteId: string): Promise<void> {
  const until = performance.now() + PATIENCE;
  while (busyAnywhere()) {
    if (performance.now() > until) return;
    await rest(100);
  }
  useApp.getState().openNote(noteId);
  // Aven's window comes to the front while the owner may be writing to the app that asked: those keys must not go
  // into a note. Nothing here has the focus until the owner presses into it; a new note takes it once it is open.
  await opened(noteId);
  await rest(100);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await ask('agent.shown', token);
}

/** Aven went online again by itself, as the owner left it before "Quit": said where they see it, with the way to end it.
    Started with Windows, the window is not shown yet: then once it is. */
export async function tellOnline(): Promise<void> {
  const { web } = await ask('agent.state');
  if (web.status !== 'online' && web.status !== 'connecting') return;
  const tell = () =>
    useApp.getState().set({
      toast: {
        text: 'Aven is online again: the apps you let in can reach your notes.',
        action: { label: 'Go offline', run: () => void ask('agent.go', false).then(() => useApp.getState().touch()) },
      },
    });
  if (document.visibilityState === 'visible') return tell();
  document.addEventListener('visibilitychange', tell, { once: true });
}

/** One change of the editor's note at a time: two at once would each see the other's as typing. */
let turn: Promise<unknown> = Promise.resolve();

export function agentNews(news: AgentNews): void {
  if (news.ask === 'change') {
    const { token, noteId } = news;
    const run = () => change(token, noteId).catch(() => ask('agent.answer', token, 'unsaved'));
    // A note the editor has nothing to do with waits for no other.
    if (open.id !== noteId && !inSight(noteId) && !holder(noteId)) void run();
    else turn = turn.then(run);
  } else if (news.ask === 'show') void show(news.token, news.noteId);
  // The online door: Settings reads how it stands again.
  else if (news.ask === 'web') useApp.getState().touch();
  else {
    const app = useApp.getState();
    void app.refresh();
    app.touch();
    if (app.spot.noteId && news.noteIds.includes(app.spot.noteId)) app.reopen();
  }
}
