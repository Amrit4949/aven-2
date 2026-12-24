/* The library as the window sees it: the same functions, each answering later. */

import { LIBRARY_CALLS, type LibraryApi } from '../../shared/api';
import { asTrouble } from './trouble';

export const library = Object.fromEntries(
  LIBRARY_CALLS.map((name) => [
    name,
    (...args: unknown[]) =>
      window.aven.call(name, args).catch((e: unknown) => {
        throw asTrouble(e);
      }),
  ]),
) as unknown as LibraryApi;
