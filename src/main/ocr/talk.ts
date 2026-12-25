/* What the main process and the picture reader say to each other. */

export interface Ask {
  id: string;
  /** Where the picture lies in the library. */
  file: string;
  /** The picture itself, where it was made smaller first. */
  bytes?: Uint8Array;
}
export type Answer = { ready: true } | { id: string; text: string; sure: number } | { id: string; failed: true };
