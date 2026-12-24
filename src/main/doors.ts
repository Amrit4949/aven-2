/* The two doors the window knocks at. Each checks who is knocking and for what before it runs anything. */

import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { APP_CALLS, LIBRARY_CALLS, type AppApi, type AppCall, type LibraryCall } from '../shared/api';
import type { Library } from './library/library';

/** What answers each name of the second door. */
export type AppAnswers = {
  [K in AppCall]: (
    ...args: Parameters<AppApi[K]>
  ) => Awaited<ReturnType<AppApi[K]>> | Promise<Awaited<ReturnType<AppApi[K]>>>;
};
type Anything = (...args: unknown[]) => unknown;

export function openDoors(win: () => BrowserWindow | null, library: () => Library, answers: Partial<AppAnswers>): void {
  const check = (event: IpcMainInvokeEvent, known: boolean, args: unknown) => {
    if (event.senderFrame !== win()?.webContents.mainFrame || !known || !Array.isArray(args))
      throw new Error('Not allowed');
  };
  ipcMain.handle('library', (event, name: LibraryCall, args: unknown[]) => {
    check(event, LIBRARY_CALLS.includes(name), args);
    const open = library();
    return (open[name] as Anything).apply(open, args);
  });
  ipcMain.handle('app', (event, name: AppCall, args: unknown[]) => {
    const answer = (APP_CALLS as readonly string[]).includes(name)
      ? (answers[name] as Anything | undefined)
      : undefined;
    check(event, Boolean(answer), args);
    return (answer as Anything)(...args);
  });
}
