/* An error that came through a door, with the reason it carries: "[full] database or disk is full". */

import { WHYS, type Why } from '../../shared/api';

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
