/* A change of a note while the window is there. The window holds the note: if it stands in the editor, what the owner
   typed is saved, the owner's typing is waited out, and the change is made in the editor as one step, which Ctrl+Z
   takes back; then it is written, after anything typed meanwhile. If the window does not hold it, it is written at
   once. */

import { randomUUID } from 'node:crypto';
import type { AgentAnswer, AgentNews, AgentPlan } from '../../shared/agent';
import type { NoteDoc } from '../../shared/doc/types';
import { Refused } from '../library/aiLog';
import type { SaveResult } from '../library/notes';
import { Refusal, type Outcome, type Plan } from './types';

/** The window gives up after 20 s of typing; this is for a window that does not answer at all. */
const PATIENCE = 30_000;

interface Pending {
  plan: () => Plan;
  made?: Plan;
  done: (result: Record<string, unknown>) => void;
  failed: (error: unknown) => void;
  timer: NodeJS.Timeout;
}

export interface WindowDoorOptions {
  /** False: there is no window that can answer, and changes are written at once. */
  ready: () => boolean;
  tell: (news: AgentNews) => void;
}

const BUSY = 'The owner is writing in this note; try again later.';
const UNSAVED = 'The words typed in this note are not saved yet; try again later.';
const SILENT = 'Aven did not answer in time. Read the note again before trying once more.';

export class WindowDoor {
  private pending = new Map<string, Pending>();
  private showing = new Map<string, () => void>();

  constructor(private readonly options: WindowDoorOptions) {}

  private now(plan: () => Plan): Record<string, unknown> {
    const made = plan();
    const outcome = made.kind === 'other' ? made.commit() : made.commit(made.next);
    return outcome.result;
  }

  change(noteId: string, plan: () => Plan): Promise<Record<string, unknown>> {
    if (!this.options.ready()) return Promise.resolve().then(() => this.now(plan));
    const token = randomUUID();
    return new Promise((done, failed) => {
      const timer = setTimeout(() => {
        const waiting = this.pending.get(token);
        // One that was made in the editor is still written when the window comes to it.
        if (waiting && !waiting.made) this.pending.delete(token);
        failed(new Refusal(SILENT));
      }, PATIENCE);
      this.pending.set(token, { plan, done, failed, timer });
      this.options.tell({ about: 'agent', ask: 'change', token, noteId });
    });
  }

  private end(token: string): Pending | undefined {
    const waiting = this.pending.get(token);
    if (!waiting) return undefined;
    clearTimeout(waiting.timer);
    this.pending.delete(token);
    return waiting;
  }

  /** The window makes no change itself. */
  answer(token: string, how: AgentAnswer): void {
    const waiting = this.end(token);
    if (!waiting) return;
    if (how !== 'free') return waiting.failed(new Refusal(how === 'busy' ? BUSY : UNSAVED));
    try {
      waiting.done(this.now(waiting.plan));
    } catch (e) {
      waiting.failed(e);
    }
  }

  /** The window has saved what was typed: the change is planned against the library as it now is. Null: it cannot
      be made, and the app has been told why. */
  plan(token: string): AgentPlan | null {
    const waiting = this.pending.get(token);
    if (!waiting) return null;
    try {
      waiting.made = waiting.plan();
    } catch (e) {
      this.end(token)?.failed(e);
      return null;
    }
    const made = waiting.made;
    if (made.kind === 'other') return { kind: 'other' };
    const { rev, base, next, title } = made;
    return { kind: 'text', rev, base, next, ...(title === undefined ? {} : { title }) };
  }

  /** The window's editor holds the change: it is written, with `doc` as the editor has it. Null: it may not be written
      as a change of the app, and the window saves what it holds as typed words. A failure of the disk is thrown, and
      the window tries again. */
  commit(token: string, doc?: NoteDoc): SaveResult | null {
    const waiting = this.pending.get(token);
    if (!waiting?.made) return null;
    const made = waiting.made;
    let outcome: Outcome;
    try {
      outcome = made.kind === 'other' ? made.commit() : made.commit(doc ?? made.next);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      this.end(token)?.failed(e);
      return null;
    }
    this.end(token)?.done(outcome.result);
    return { ok: true, rev: outcome.rev ?? 0, updatedAt: outcome.updatedAt ?? Date.now() };
  }

  show(noteId: string): Promise<void> {
    if (!this.options.ready())
      return Promise.reject(new Refusal('Aven’s window is not open yet; try again in a moment.'));
    const token = randomUUID();
    return new Promise((done, failed) => {
      const timer = setTimeout(() => {
        this.showing.delete(token);
        failed(new Refusal('The owner is busy in Aven; the note was not opened.'));
      }, PATIENCE);
      this.showing.set(token, () => {
        clearTimeout(timer);
        done();
      });
      this.options.tell({ about: 'agent', ask: 'show', token, noteId });
    });
  }
  shown(token: string): void {
    this.showing.get(token)?.();
    this.showing.delete(token);
  }

  /** The window went, or is loaded anew: nothing waits for it any more. */
  closed(): void {
    for (const token of this.pending.keys()) this.end(token)?.failed(new Refusal('Aven is closing.'));
    this.showing.clear();
  }
}
