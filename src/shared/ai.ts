/* What the window and the main process tell each other about the helper, and the words for each way it can fail.
   The key itself is never in any of this: the window can give a new one and ask whether there is one. */

export type JobId =
  'explain' | 'shorten' | 'points' | 'translate' | 'correct' | 'questions' | 'ask' | 'picture' | 'try';

export type Language = 'same' | 'english' | 'hindi';
export interface AiSettings {
  /** Off: no trace of the helper but its group in Settings. */
  on: boolean;
  /** As the service names it, "models/…"; '' while none is chosen. */
  model: string;
  language: Language;
}
/** The setting `ai`, with what is missing filled in. It never holds the key. */
export function aiSettings(value: unknown): AiSettings {
  const v = (value ?? {}) as Partial<Record<keyof AiSettings, unknown>>;
  return {
    on: v.on !== false,
    model: typeof v.model === 'string' ? v.model : '',
    language: v.language === 'english' || v.language === 'hindi' ? v.language : 'same',
  };
}

export interface AiAsk {
  /** Made by the window, a new one for each question: pieces of the answer carry it. */
  id: string;
  job: JobId;
  /** The title of the note, sent only with a whole note. */
  title?: string;
  /** The words that are sent, as Markdown: exactly what the line at the foot of the box names. */
  text?: string;
  /** What was typed into the field of the box. */
  question?: string;
  /** For `questions`. */
  exam?: 'prelims' | 'mains';
  count?: number;
  /** For `picture`: the id of the file. */
  picture?: string;
}

export interface AiModel {
  name: string;
  label: string;
}

export type TroubleWhy =
  | 'offline'
  | 'silent'
  | 'key'
  | 'used'
  | 'content'
  | 'long'
  | 'model'
  | 'busy'
  | 'country'
  | 'nokey'
  | 'nomodel'
  | 'picture'
  | 'stopped'
  | 'other';

export interface Trouble {
  why: TroubleWhy;
  /** Seconds until it may work again, when the service names them. */
  wait?: number;
}

export type AiAnswer =
  /** `cut`: the answer is not whole, so it may not take the place of words. `typed`: the picture has words that
      the owner typed. */
  { ok: true; text: string; cut: 'length' | 'broke' | null; typed?: boolean } | ({ ok: false } & Trouble);

export type AiModels = { ok: true; models: AiModel[] } | ({ ok: false } & Trouble);

export interface AiState {
  /** Whether a key is kept. */
  key: boolean;
  /** Whether this computer can lock one. */
  canKeep: boolean;
}
export type KeyResult = 'kept' | 'cannot' | 'bad';
export type OldKeyResult = 'kept' | 'cannot' | 'none' | 'open' | 'unreadable';

export const CANNOT_LOCK = 'This computer cannot lock a key, so Aven keeps none. Nothing was written.';

/** How long, for a person: "34 seconds", "2 minutes", "about 3 hours". */
export function waitWords(seconds: number): string {
  const s = Math.ceil(seconds);
  if (s < 90) return `${s} ${s === 1 ? 'second' : 'seconds'}`;
  if (s < 5400) return `${Math.ceil(s / 60)} minutes`;
  return `about ${Math.round(s / 3600)} hours`;
}

export function troubleWords({ why, wait }: Trouble): string {
  switch (why) {
    case 'offline':
      return 'Google could not be reached. See that this computer is on the internet, then try again.';
    case 'silent':
      return 'Nothing came from Google for a minute, so Aven stopped. Try again.';
    case 'key':
      return 'Google does not accept the key. Put it in again in Settings, AI helper.';
    case 'used':
      return `Used up for now.${wait ? ` Try again in ${waitWords(wait)}.` : ' Try again later, or choose another model.'}`;
    case 'content':
      return 'Google refused to answer this because of its content.';
    case 'long':
      return 'This is too long for the helper. Choose a smaller part.';
    case 'model':
      return 'The chosen model is not there any more. Choose another one.';
    case 'busy':
      return 'Google is busy just now. Try again in a little while.';
    case 'country':
      return 'Google does not serve this key here without billing. See the key at Google.';
    case 'nokey':
      return 'The key cannot be opened on this computer. Put it in again in Settings, AI helper.';
    case 'nomodel':
      return 'No model is chosen yet.';
    case 'picture':
      return 'This picture cannot be sent: it is not there, too large, or of a kind the helper cannot read.';
    case 'stopped':
      return 'Stopped.';
    case 'other':
      return 'Google answered in a way Aven does not know. Try again.';
  }
}
