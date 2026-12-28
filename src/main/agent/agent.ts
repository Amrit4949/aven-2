/* The door every AI app goes through, whichever way it came: whether AI apps are switched on, who is asking, whether it
   was stopped, whether the inputs are as its schema says, and then the action. What goes back holds no path, no error's
   text, no setting and no key: an app's answers go to its company. */

import { AGENT_OFF, type AgentChange, type AgentDoor, type AgentState, type AgentUndone } from '../../shared/agent';
import { CannotChange } from '../../shared/agent/words';
import { Unreadable } from '../../shared/agent/read';
import { PLAIN } from '../../shared/trouble';
import { WebError, webAddress } from '../import/web';
import { Refused } from '../library/library';
import { why } from '../library/trouble';
import { actionsOf } from './actions';
import type { Apps } from './apps';
import { wrong } from './check';
import { short } from './content';
import { undoPlan } from './undo';
import { Refusal, type Action, type Answer, type Deps, type Plan, type Who } from './types';
import type { WindowDoor } from './window';

/** An app's name is at most so long, in signs. */
export const NAME_MOST = 40;
const HOUR = 3_600_000;
export const MOST_TRASHED = 20;
export const MOST_CHANGED = 100;
/** Notes an app may make in an hour. */
export const MOST_MADE = 300;

const WEB: Record<string, string> = {
  address: 'That is no web address.',
  private: 'That address is not on the public web.',
  gone: 'The picture is not there.',
  refused: 'The site did not give the picture.',
  slow: 'The site took too long.',
  large: 'That picture is larger than 20 MB.',
  unreachable: 'The site could not be reached.',
};

export interface AgentOptions extends Omit<Deps, 'change' | 'show' | 'wrote' | 'mayMake' | 'noWebPictures'> {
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
      change: (who, noteId, plan, trash) => this.change(who, noteId, plan, trash),
      mayMake: (who) => this.mayMake(who),
      noWebPictures: (who, addresses) => {
        if (who.door !== 'online' || !addresses.length) return null;
        if (!options.apps.fetches()) return NO_WEB;
        // Also one that only stands in the note until the owner presses "Get it".
        return addresses.every(isOpenWeb) ? null : NOT_OPEN;
      },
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

  private async change(who: Who, noteId: string, plan: () => Plan, trash = false): Promise<Record<string, unknown>> {
    this.brake(who, noteId, trash);
    const result = await this.options.window.change(noteId, () => {
      // Again where it is made, after the wait: calls that wait side by side must not all get past the brake, and the
      // owner may have switched AI apps off meanwhile, disconnected this app, or taken its writing away.
      this.stillMay(who);
      this.brake(who, noteId, trash);
      return plan();
    });
    this.options.wrote(noteId);
    return result;
  }

  private stillMay(who: Who): void {
    const { apps } = this.options;
    if (!apps.on(who.door)) throw new Refusal(AGENT_OFF);
    const record = apps.find(who);
    if (who.door === 'online' && !record) throw new Refusal(GONE);
    if (this.stopped(who)) throw new Refusal(STOPPED);
    if (record?.readOnly) throw new Refusal(ONLY_READ);
  }

  /** When the brake of this app, or on this computer of all apps together, counts from. */
  private since(who: Who): number {
    const { apps } = this.options;
    const own = apps.find(who);
    const records = who.door === 'here' ? apps.at('here') : own ? [own] : [];
    return Math.max(this.now() - HOUR, ...records.map((r) => r.allowedAt ?? 0));
  }
  private counts(who: Who) {
    const of = who.door === 'online' ? { signin: who.signin! } : { door: 'here' as const };
    return this.options.library().aiCounts(of, this.since(who));
  }
  private stop(who: Who): never {
    const record = this.options.apps.find(who);
    if (record) this.options.apps.stop(record);
    throw new Refusal(STOPPED);
  }

  /** Stops an app that would put more than 20 notes into the trash, or change more than 100, within an hour. On this
      computer an app is told from another only by the name it gives, and may give any: so what comes by that door is
      counted together. Online each app has signed in, and is counted by itself. */
  private brake(who: Who, noteId: string, trash: boolean): void {
    const { changed, trashed } = this.counts(who);
    const over = (had: string[], most: number) => !had.includes(noteId) && had.length + 1 > most;
    if (over(changed, MOST_CHANGED) || (trash && over(trashed, MOST_TRASHED))) this.stop(who);
  }
  private mayMake(who: Who): void {
    this.stillMay(who);
    if (this.counts(who).made >= MOST_MADE) this.stop(who);
  }

  /** One that is stopped on this computer stops that door: it could come back under any other name. */
  private stopped(who: Who): boolean {
    const { apps } = this.options;
    const records = who.door === 'here' ? apps.at('here') : [apps.find(who)];
    return records.some((r) => r?.stoppedAt !== undefined);
  }

  /** Runs one action for an app. `signin`: online, which sign-in it came with. Every refusal and failure is a
      `Refusal` with words for the app. */
  async call(door: AgentDoor, app: unknown, name: unknown, input: unknown, signin?: string): Promise<Answer> {
    // Many that come at once begin one after another, with the window's turn between them: each is short, and together
    // they held the app for longer than a letter typed may wait. One that waits for the owner holds up no other.
    this.begun = this.begun.then(() => new Promise((next) => setImmediate(next)));
    await this.begun;
    if (!this.options.apps.on(door)) throw new Refusal(AGENT_OFF);
    const said = typeof app === 'string' ? app.toWellFormed().trim() : '';
    // eslint-disable-next-line no-control-regex
    if (!said || [...said].length > NAME_MOST || /[\u0000-\u001f\u007f-\u009f]/.test(said))
      throw new Refusal(`An app gives a name of 1 to ${NAME_MOST} signs.`);
    const who: Who = { door, name: said, ...(door === 'online' ? { signin: signin ?? '' } : {}) };
    const action = this.actions.find((a) => a.name === name);
    if (!action) throw new Refusal('There is no such action.');
    if (this.stopped(who)) throw new Refusal(STOPPED);
    const record = this.options.apps.visit(who);
    if (!record) throw new Refusal(GONE);
    if (record.readOnly && !action.reads) throw new Refusal(ONLY_READ);
    const given = input ?? {};
    const bad = wrong(given, action.input);
    if (bad) throw new Refusal(bad);
    let answer: Answer;
    try {
      answer = await action.run(who, given as Record<string, unknown>);
    } catch (e) {
      throw this.said(e);
    }
    // Disconnected while it ran: nothing more goes out to it.
    if (door === 'online' && !this.options.apps.find(who)) throw new Refusal(GONE);
    return answer;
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

  state(): Pick<AgentState, 'here' | 'online' | 'apps'> {
    return this.options.apps.state();
  }
  turn(door: AgentDoor, on: boolean): void {
    this.options.apps.turn(door === 'online' ? 'online' : 'here', on === true);
  }
  letOn(id: string): void {
    this.options.apps.letOn(String(id));
  }
  readOnly(id: string, on: boolean): void {
    this.options.apps.readOnly(String(id), on === true);
  }

  /** "What AI apps did", the newest first. */
  log(offset: number): { changes: AgentChange[]; more: boolean } {
    const rows = this.options.library().aiChanges(51, Math.max(0, Math.floor(Number(offset)) || 0));
    return {
      changes: rows.slice(0, 50).map((c) => ({ id: c.id, at: c.at, app: c.app, online: c.door === 'online', noteId: c.noteId, note: c.note === null ? null : short(c.note || 'Untitled', 80), what: c.what, undone: c.undoneAt !== null })), // prettier-ignore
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

  /** The owner's "Undo all since": every change of the app that made this one, from this one on, the newest first. */
  async undoSince(changeId: string): Promise<AgentUndone> {
    const rows = this.options.library().aiSince(String(changeId));
    // A change the app itself took back again within these is nothing to take back, and neither is the taking back.
    const below = new Map<string, string>();
    const ids = new Set(rows.map((r) => r.id));
    for (const r of rows) if (r.undoneBy !== null && ids.has(r.undoneBy)) below.set(r.undoneBy, r.id);
    const deep = (id: string): number => (below.has(id) ? 1 + deep(below.get(id)!) : 1);
    let taken = 0;
    let kept = 0;
    for (const row of rows) {
      if (row.undoneAt !== null || deep(row.id) % 2 === 0) continue;
      await new Promise((next) => setImmediate(next));
      const got = await this.undo(row.id);
      if (got.ok) taken += 1;
      if (!got.ok || got.said) kept += 1;
    }
    const said = `${taken} change${taken === 1 ? '' : 's'} taken back.`;
    return { ok: true, said: kept ? `${said} ${kept} could not be taken back whole: what was changed since stays.` : said }; // prettier-ignore
  }

  close(): void {
    this.options.window.closed();
    this.options.apps.close();
  }
}

/** An address of the public web over https, as far as the address itself tells. */
function isOpenWeb(address: string): boolean {
  try {
    return webAddress(address, null).protocol === 'https:';
  } catch {
    return false;
  }
}

const NOT_OPEN = 'A picture’s address must be https, and on the public web.';
const STOPPED = 'Aven has stopped this: too many notes were changed or made in an hour. The owner can let it go on in Aven, under Settings, AI apps.'; // prettier-ignore
const ONLY_READ = 'The owner lets this app only read.';
export const GONE = 'This app is not let in any more. The owner can add Aven to it again.';
const NO_WEB = 'Aven does not fetch web addresses for apps that came online. Send the picture as "data" (700 KB at most); or the owner can allow it in Aven, under Settings, AI apps.'; // prettier-ignore
