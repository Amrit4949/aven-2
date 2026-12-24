/* The second door as the window sees it: ask('library.copies'). */

import type { AppApi } from '../../shared/api';
import { asTrouble } from './trouble';

export function ask<K extends keyof AppApi>(
  name: K,
  ...args: Parameters<AppApi[K]>
): Promise<Awaited<ReturnType<AppApi[K]>>> {
  return window.aven.ask(name, args).catch((e: unknown) => {
    throw asTrouble(e);
  }) as Promise<Awaited<ReturnType<AppApi[K]>>>;
}
