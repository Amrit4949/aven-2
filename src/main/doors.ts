/* The two doors the window knocks at. Each checks who is knocking and for what before it runs anything. */

import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { APP_CALLS, LIBRARY_CALLS, type AppApi, type AppCall, type LibraryCall } from '../shared/api';
import type { Library } from './library/library';
import { tagged } from './library/trouble';

/** What answers each name of the second door. */
export type AppAnswers = {
  [K in AppCall]: (
    ...args: Parameters<AppApi[K]>
  ) => Awaited<ReturnType<AppApi[K]>> | Promise<Awaited<ReturnType<AppApi[K]>>>;
};
type Anything = (...args: unknown[]) => unknown;

export function openDoors(
  win: () => BrowserWindow | null,
  library: () => Library,
  answers: AppAnswers,
  /** Takes files that the bridge read the places of: dropped or pasted ones. */
  take: (paths: string[]) => Promise<unknown>,
  /** The same, for files that are to come in as notes of their own. */
  offer: (paths: string[]) => boolean,
  /** Told after a write of the first door has worked, and of every error. */
  hear: { wrote: (name: LibraryCall, args: unknown[], result: unknown) => void; failed: (error: unknown) => void },
): void {
  const check = (event: IpcMainInvokeEvent, known: boolean, args: unknown) => {
    if (event.senderFrame !== win()?.webContents.mainFrame || !known || !Array.isArray(args))
      throw new Error('Not allowed');
  };
  // Every error leaves with its reason in front: the window can only read the words of an error.
  ipcMain.handle('library', async (event, name: LibraryCall, args: unknown[]) => {
    check(event, LIBRARY_CALLS.includes(name), args);
    try {
      const open = library();
      const result = await (open[name] as Anything).apply(open, args);
      hear.wrote(name, args, result);
      return result;
    } catch (e) {
      hear.failed(e);
      throw tagged(e);
    }
  });
  // Only the bridge calls this, with places it read from files of the computer.
  ipcMain.handle('take', async (event, paths: unknown) => {
    check(event, Array.isArray(paths) && paths.every((p) => typeof p === 'string'), []);
    try {
      return await take(paths as string[]);
    } catch (e) {
      hear.failed(e);
      throw tagged(e);
    }
  });
  ipcMain.handle('bring-in', (event, paths: unknown) => {
    check(event, Array.isArray(paths) && paths.every((p) => typeof p === 'string'), []);
    return offer(paths as string[]);
  });
  ipcMain.handle('app', async (event, name: AppCall, args: unknown[]) => {
    const known = (APP_CALLS as readonly string[]).includes(name);
    const answer = known ? (answers[name] as Anything) : undefined;
    check(event, Boolean(answer), args);
    try {
      return await (answer as Anything)(...args);
    } catch (e) {
      hear.failed(e);
      throw tagged(e);
    }
  });
}
