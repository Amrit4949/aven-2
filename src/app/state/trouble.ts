/* An error that came through a door, with the reason it carries: "[full] database or disk is full". */

import { WHYS, type Why } from '../../shared/api';
import { NO_NOTE } from '../../shared/trouble';

export class Trouble extends Error {
  constructor(
    readonly why: Why,
    message: string,
  ) {
    super(message);
    this.name = 'Trouble';
  }
}

const TAG = new RegExp(`\\[(${WHYS.join('|')})\\]`);

export function asTrouble(error: unknown): Trouble {
  const message = error instanceof Error ? error.message : String(error);
  return new Trouble((TAG.exec(message)?.[1] as Why | undefined) ?? 'other', message);
}

/** The library answered, and has no such note. Any other error means that it could not be read just now. */
export const noSuchNote = (error: unknown): boolean => asTrouble(error).message.includes(`${NO_NOTE} `);
