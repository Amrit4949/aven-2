/* The door of the helper: the key, the list of models, and one question at a time. The key is taken from `secrets`
   only here, just before it is used, and is given to nobody else. */

import { readFile, stat } from 'node:fs/promises';
import {
  aiSettings,
  hasRead,
  type AiAnswer,
  type AiAsk,
  type AiModels,
  type AiState,
  type KeyResult,
  type OldKeyResult,
} from '../../shared/ai';
import type { News } from '../../shared/api';
import type { Library } from '../library/library';
import type { OldKey } from '../old/key';
import { CannotRead } from '../old/types';
import type { Secrets } from '../secrets';
import type { Gemini, Part } from './gemini';
import { onlyPicture } from './onlyPicture';
import { isJob, questionFor } from './jobs';

/** The name of the key in `secrets`. */
const KEY = 'gemini';
/** The kinds of picture that Google takes and Aven keeps. */
const PICTURES = ['image/png', 'image/jpeg', 'image/webp'];
/** A question may hold 20 MB in all, and a picture grows by a third on the way. */
const LARGEST = 14_000_000;
/** More words than this in one question are never one note that a person wrote. */
const LONGEST = 2_000_000;

export interface HelperNeeds {
  secrets: Secrets;
  library: () => Library;
  gemini: Gemini;
  tell: (news: News) => void;
  /** Reads the key of the old Aven out of its folder. */
  oldKey: () => Promise<OldKey | null>;
}

const string = (v: unknown): v is string | undefined => v === undefined || typeof v === 'string';

export class Helper {
  private running: { id: string; stop: AbortController } | null = null;

  constructor(private readonly needs: HelperNeeds) {}

  async state(): Promise<AiState> {
    return { key: this.needs.secrets.has(KEY), canKeep: await this.needs.secrets.can() };
  }

  async keep(key: unknown): Promise<KeyResult> {
    const clean = typeof key === 'string' ? key.trim() : '';
    // Whatever its shape, a key is one word of plain signs. A sentence pasted by mistake is not kept.
    if (!/^[!-~]{8,500}$/.test(clean)) return 'bad';
    return (await this.needs.secrets.keep(KEY, clean)) ? 'kept' : 'cannot';
  }

  async forget(): Promise<void> {
    this.stop();
    await this.needs.secrets.forget(KEY);
  }

  /** The key, and the model that was chosen there when none is chosen here. */
  async old(): Promise<OldKeyResult> {
    if (!(await this.needs.secrets.can())) return 'cannot';
    let found: OldKey | null;
    try {
      found = await this.needs.oldKey();
    } catch (e) {
      if (!(e instanceof CannotRead)) return 'unreadable';
      return e.why === 'open' ? 'open' : e.why === 'none' ? 'none' : 'unreadable';
    }
    if (!found) return 'none';
    const kept = await this.keep(found.key);
    if (kept !== 'kept') return kept === 'bad' ? 'none' : 'cannot';
    const library = this.needs.library();
    const now = aiSettings(library.setting('ai'));
    const model = found.model && !found.model.startsWith('models/') ? `models/${found.model}` : found.model;
    if (!now.model && model) library.saveSetting('ai', { ...now, model });
    return 'kept';
  }

  async models(): Promise<AiModels> {
    const key = await this.needs.secrets.take(KEY);
    if (!key) return { ok: false, why: 'nokey' };
    return this.needs.gemini.models(key, new AbortController().signal);
  }

  /** A new question ends the one before. */
  async ask(ask: AiAsk): Promise<AiAnswer> {
    if (!isJob(ask?.job)) return { ok: false, why: 'other' };
    if (
      typeof ask.id !== 'string' ||
      !ask.id ||
      ![ask.title, ask.text, ask.question, ask.picture].every(string) ||
      (ask.text?.length ?? 0) + (ask.question?.length ?? 0) + (ask.title?.length ?? 0) > LONGEST
    )
      return { ok: false, why: 'long' };
    this.stop();
    const stop = new AbortController();
    const mine = { id: ask.id, stop };
    this.running = mine;
    try {
      const settings = aiSettings(this.needs.library().setting('ai'));
      // Switched off, nothing is sent, whatever asks for it.
      if (!settings.on) return { ok: false, why: 'stopped' };
      // Nothing of a note goes before the person was told what Google may do with it.
      if (ask.job !== 'try' && !hasRead(settings)) return { ok: false, why: 'unread' };
      const key = await this.needs.secrets.take(KEY);
      if (!key) return { ok: false, why: 'nokey' };
      if (!settings.model) return { ok: false, why: 'nomodel' };
      const picture = ask.job === 'picture' ? await this.picture(ask.picture ?? '') : undefined;
      if (picture === null) return { ok: false, why: 'picture' };
      // Stopped while the key was opened or the picture read: nothing is sent any more.
      if (stop.signal.aborted) return { ok: false, why: 'stopped' };
      const question = questionFor(ask, settings.model, settings.language, picture);
      const answer = await this.needs.gemini.ask(
        key,
        question,
        (text) => this.needs.tell({ about: 'ai', id: ask.id, text }),
        stop.signal,
      );
      if (answer.ok && picture && this.needs.library().wordsTyped(ask.picture!)) return { ...answer, typed: true };
      return answer;
    } finally {
      if (this.running === mine) this.running = null;
    }
  }

  private async picture(id: string): Promise<Part | null> {
    const file = this.needs.library().fileOf(id);
    if (!file || !PICTURES.includes(file.mime)) return null;
    try {
      if ((await stat(file.path)).size > LARGEST) return null;
      const bytes = onlyPicture(await readFile(file.path));
      return bytes && { inlineData: { mimeType: file.mime, data: bytes.toString('base64') } };
    } catch {
      return null;
    }
  }

  /** Ends the running question; with an id, only that one. */
  stop(id?: string): void {
    if (this.running && (id === undefined || this.running.id === id)) this.running.stop.abort();
  }
}
