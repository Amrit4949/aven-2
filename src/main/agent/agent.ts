/* The door every AI app goes through, whichever way it came: whether AI apps are switched on, who is asking, whether it
   was stopped, whether the inputs are as its schema says, and then the action. What goes back holds no path, no error's
   text, no setting and no key: an app's answers go to its company. */

import { AGENT_OFF, type AgentChange, type AgentDoor, type AgentState, type AgentUndone } from '../../shared/agent';
import { CannotChange } from '../../shared/agent/words';
import { Unreadable } from '../../shared/agent/read';
import { PLAIN } from '../../shared/trouble';
import { WebError } from '../import/web';
import { Refused } from '../library/library';
import { why } from '../library/trouble';
import { actionsOf } from './actions';
import type { Apps } from './apps';
import { wrong } from './check';
import { short } from './content';
import { undoPlan } from './undo';
import { Refusal, type Action, type Answer, type Deps, type Plan } from './types';
import type { WindowDoor } from './window';

/** An app's name is at most so long, in signs. */
export const NAME_MOST = 40;
const HOUR = 3_600_000;
export const MOST_TRASHED = 20;
export const MOST_CHANGED = 100;

const WEB: Record<string, string> = {
  address: 'That is no web address.',
  private: 'That address is not on the public web.',
  gone: 'The picture is not there.',
  refused: 'The site did not give the picture.',
  slow: 'The site took too long.',
  large: 'That picture is larger than 20 MB.',
  unreachable: 'The site could not be reached.',
};

export interface AgentOptions extends Omit<Deps, 'change' | 'show' | 'wrote'> {
  apps: Apps;
  window: WindowDoor;
  /** Brings the window forward, for a note an app wants shown. */
  front?: () => void;
  /** After any write: the Drive copy and the window hear of it. */
  wrote: (noteId: string | null) => void;
  failed: (error: unknown) => void;
  now?: () => number;
}

export class Agent {
  readonly actions: Action[];
  private readonly deps: Deps;
  /** The last call that began. */
  private begun: Promise<void> = Promise.resolve();

  constructor(private readonly options: AgentOptions) {
    this.deps = {
      ...options,
      change: (app, noteId, plan, trash) => this.change(app, noteId, plan, trash),
      show: async (noteId) => {
        await options.window.show(noteId);
        options.front?.();
      },
    };
    this.actions = actionsOf(this.deps);
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private async change(app: string, noteId: string, plan: () => Plan, trash = false): Promise<Record<string, unknown>> {
    this.brake(app, noteId, trash);
    const result = await this.options.window.change(noteId, () => {
      // Again where it is made, after the wait: calls that wait side by side must not all get past the brake, and the
      // owner may have switched AI apps off meanwhile, or taken this app's writing away.
      this.stillMay(app);
      this.brake(app, noteId, trash);
      return plan();
    });
    this.options.wrote(noteId);
    return result;
  }

  private stillMay(app: string): void {
    const records = this.options.apps.named(app);
    if (!records.some((r) => this.options.apps.on(r.door))) throw new Refusal(AGENT_OFF);
    if (records.some((r) => this.stopped(r.door, app))) throw new Refusal(STOPPED);
    if (records.some((r) => r.readOnly)) throw new Refusal('The owner lets this app only read.');
  }

  /** Stops an app that would put more than 20 notes into the trash, or change more than 100, within an hour. On this
      computer an app is told from another only by the name it gives, and may give any: so what comes by that door is
      counted together. Online each app has signed in, and is counted by itself. */
  private brake(app: string, noteId: string, trash: boolean): void {
    const { apps } = this.options;
    const records = apps.named(app);
    const local = records.some((r) => r.door === 'here');
    const since = Math.max(this.now() - HOUR, ...(local ? apps.at('here') : records).map((r) => r.allowedAt ?? 0));
    const { changed, trashed } = this.options.library().aiCounts(local ? { but: apps.onlyOnline() } : { app }, since);
    const over = (had: string[], most: number) => !had.includes(noteId) && had.length + 1 > most;
    if (over(changed, MOST_CHANGED) || (trash && over(trashed, MOST_TRASHED))) {
      records.forEach((r) => apps.stop(r));
      throw new Refusal(STOPPED);
    }
  }

  /** One that is stopped on this computer stops the door: it could come back under any other name. */
  private stopped(door: AgentDoor, app: string): boolean {
    const { apps } = this.options;
    return (door === 'here' ? apps.at('here') : apps.named(app).filter((r) => r.door === door)).some((r) => r.stoppedAt !== undefined); // prettier-ignore
  }

  /** Runs one action for an app. Every refusal and failure is a `Refusal` with words for the app. */
  async call(door: AgentDoor, app: unknown, name: unknown, input: unknown): Promise<Answer> {
    // Many that come at once begin one after another, with the window's turn between them: each is short, and together
    // they held the app for longer than a letter typed may wait. One that waits for the owner holds up no other.
    this.begun = this.begun.then(() => new Promise((next) => setImmediate(next)));
    await this.begun;
    if (!this.options.apps.on(door)) throw new Refusal(AGENT_OFF);
    const who = typeof app === 'string' ? app.toWellFormed().trim() : '';
    // eslint-disable-next-line no-control-regex
    if (!who || [...who].length > NAME_MOST || /[\u0000-\u001f\u007f-\u009f]/.test(who))
      throw new Refusal(`An app gives a name of 1 to ${NAME_MOST} signs.`);
    const action = this.actions.find((a) => a.name === name);
    if (!action) throw new Refusal('There is no such action.');
    if (this.stopped(door, who)) throw new Refusal(STOPPED);
    const record = this.options.apps.visit(door, who);
    if (record.readOnly && !action.reads) throw new Refusal('The owner lets this app only read.');
    const given = input ?? {};
    const bad = wrong(given, action.input);
    if (bad) throw new Refusal(bad);
    try {
      return await action.run(who, given as Record<string, unknown>);
    } catch (e) {
      throw this.said(e);
    }
  }

  private said(e: unknown): Refusal {
    if (e instanceof Refusal) return e;
    if (e instanceof Refused || e instanceof CannotChange || e instanceof Unreadable) return new Refusal(e.message);
    if (e instanceof WebError) return new Refusal(WEB[e.why] ?? 'The picture did not come.');
    try {
      this.options.failed(e);
    } catch {
      // What cannot even be written down is still not told to the app.
    }
    const kind = why(e);
    return new Refusal(kind === 'other' ? 'Aven could not do that just now.' : `Aven could not do that: ${PLAIN[kind]}.`); // prettier-ignore
  }

  // ---- for the owner, in Settings -----------------------------------------------------------------

  state(): AgentState {
    return this.options.apps.state();
  }
  turn(door: AgentDoor, on: boolean): AgentState {
    this.options.apps.turn(door === 'online' ? 'online' : 'here', on === true);
    return this.state();
  }
  letOn(id: string): AgentState {
    this.options.apps.letOn(String(id));
    return this.state();
  }
  readOnly(id: string, on: boolean): AgentState {
    this.options.apps.readOnly(String(id), on === true);
    return this.state();
  }
  disconnect(id: string): AgentState {
    this.options.apps.disconnect(String(id));
    return this.state();
  }

  /** "What AI apps did", the newest first. */
  log(offset: number): { changes: AgentChange[]; more: boolean } {
    const rows = this.options.library().aiChanges(51, Math.max(0, Math.floor(Number(offset)) || 0));
    return {
      changes: rows.slice(0, 50).map((c) => ({ id: c.id, at: c.at, app: c.app, noteId: c.noteId, note: c.note === null ? null : short(c.note || 'Untitled', 80), what: c.what, undone: c.undoneAt !== null })), // prettier-ignore
      more: rows.length > 50,
    };
  }

  /** The owner's "Undo". */
  async undo(changeId: string): Promise<AgentUndone> {
    try {
      const { noteId, plan } = undoPlan(this.deps, String(changeId), null);
      let result: Record<string, unknown>;
      if (noteId) result = await this.options.window.change(noteId, plan);
      else {
        const made = plan();
        result = (made.kind === 'other' ? made.commit() : made.commit(made.next)).result;
      }
      this.options.wrote(noteId);
      return { ok: true, ...(typeof result.kept === 'string' ? { said: result.kept } : {}) };
    } catch (e) {
      return { ok: false, said: this.said(e).message };
    }
  }

  close(): void {
    this.options.window.closed();
    this.options.apps.close();
  }
}

const STOPPED = 'Aven has stopped this: too many notes were changed in an hour. The owner can let it go on in Aven, under Settings, AI apps.'; // prettier-ignore
