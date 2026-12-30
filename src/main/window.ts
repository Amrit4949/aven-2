/* The one window: how it looks, where it may go, and how it closes. */

import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Flushed } from '../shared/api';
import { devAddress } from './testFolder';

const here = import.meta.dirname;
const GROUND = { light: '#f5f5f4', paper: '#efede9', dark: '#131312' } as const;
const TEXT = { light: '#1d1d1f', paper: '#201e1d', dark: '#f2f0ee' } as const;
type Theme = keyof typeof GROUND;

const statePath = () => path.join(app.getPath('userData'), 'window.json');
function windowState(): { width: number; height: number; x?: number; y?: number; full?: boolean; theme: Theme } {
  const [width = 1360, height = 860] = (process.env.AVEN_SIZE ?? '').split('x').filter(Boolean).map(Number);
  const start = { width, height, theme: 'light' as Theme };
  try {
    return { ...start, ...(JSON.parse(readFileSync(statePath(), 'utf8')) as object) };
  } catch {
    return start;
  }
}

/** Started with Windows while online, or closed before it was ever shown: the window is there, and not shown. */
const unseen = new WeakSet<BrowserWindow>();
/** Those that wait for the window to be seen. */
const waiting = new Set<() => void>();

/** Ends once the window can be seen, or at once where it is not to be seen: the library must be open for the Drive copy
    and for AI apps also then. */
export function shown(win: BrowserWindow | null): Promise<void> {
  if (!win || win.isVisible() || unseen.has(win)) return Promise.resolve();
  return new Promise((done) => {
    waiting.add(done);
    win.once('show', () => done());
  });
}

export interface Staying {
  /** Closing the window is to hide it and keep Aven running. Only where its sign stands by the clock: without it nobody
      could find Aven again. */
  keeps: () => boolean;
  /** It was hidden. */
  hidden: () => void;
}

export function openWindow(staying?: Staying, hidden = false): BrowserWindow {
  const { theme, full, ...place } = windowState();
  let now: Theme = theme;
  const win = new BrowserWindow({
    ...place,
    minWidth: 480,
    minHeight: 400,
    show: false,
    backgroundColor: GROUND[theme],
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: GROUND[theme], symbolColor: TEXT[theme], height: 40 },
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  // The window's words can be there before its first show: closed to the sign by the clock in that moment, the late
  // show must not bring it back.
  let hiddenByClose = false;
  if (hidden) unseen.add(win);
  else {
    if (full) win.maximize();
    win.once('ready-to-show', () => {
      if (!hiddenByClose) win.show();
    });
  }
  // Quit, from the sign by the clock or by Aven itself, closes; only the window's own close may hide.
  let quitting = false;
  app.on('before-quit', () => (quitting = true));
  const dev = devAddress(process.env);
  void win.loadURL(dev ?? 'aven://app/');

  // The window shows Aven and nothing else; a web address opens in the browser.
  const outside = (url: string) => {
    if (/^(https?:|mailto:)/i.test(url)) void shell.openExternal(url);
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    outside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== dev && !url.startsWith('aven://app/')) {
      e.preventDefault();
      outside(url);
    }
  });

  const onTheme = (_: unknown, next: Theme) => {
    if (!(next in GROUND)) return;
    now = next;
    nativeTheme.themeSource = next === 'dark' ? 'dark' : 'light';
    win.setTitleBarOverlay({ color: GROUND[next], symbolColor: TEXT[next], height: 40 });
    win.setBackgroundColor(GROUND[next]);
  };
  ipcMain.removeAllListeners('theme');
  ipcMain.on('theme', onTheme);

  // Closing waits for the last words. Aven closes by itself only when the window says all are saved.
  let ready = false;
  let asking = false;
  win.on('close', (e) => {
    try {
      writeFileSync(statePath(), JSON.stringify({ ...win.getNormalBounds(), full: win.isMaximized(), theme: now }));
    } catch {
      // Where the window stood is not worth a word. On a full disk this must not stop the question below.
    }
    if (ready) return;
    e.preventDefault();
    if (!quitting && staying?.keeps()) {
      hiddenByClose = true;
      unseen.add(win);
      win.hide();
      for (const done of waiting) done();
      waiting.clear();
      staying.hidden();
      return;
    }
    if (asking) return;
    asking = true;
    void mayClose(win)
      .then((yes) => {
        if (!yes) return void (quitting = false);
        ready = true;
        win.close();
      })
      // A question that could not be put leaves the window open, and it can be asked again.
      .finally(() => {
        asking = false;
      });
  });
  return win;
}

/** Asks the window to save, and the person when it could not. True: the window may go. */
async function mayClose(win: BrowserWindow): Promise<boolean> {
  ipcMain.removeAllListeners('flushed');
  const answer = new Promise<Flushed>((done) => {
    ipcMain.once('flushed', (_event, how: unknown) => done(how === 'saved' || how === 'kept' ? how : 'lost'));
  });
  const { webContents } = win;
  const put = () => webContents.send('flush');
  put();
  // A page that is still being loaded hears nothing of it: it is asked once it is there.
  if (webContents.isLoadingMainFrame()) webContents.once('dom-ready', put);
  void answer.then(() => webContents.off('dom-ready', put));
  for (;;) {
    let late: NodeJS.Timeout | undefined;
    const silence = new Promise<null>((done) => {
      late = setTimeout(done, 4000, null);
    });
    const how = await Promise.race([answer, silence]);
    clearTimeout(late);
    if (how === 'saved') return true;
    if (how) {
      const detail =
        how === 'kept'
          ? 'They have been kept aside. If you close now, they come back as a note when Aven next starts.'
          : 'They could not be kept aside either. If you close now they are lost. Keep Aven open and copy them to another place.';
      return secondChosen(win, 'Your last words are not saved yet.', detail, 'Keep Aven open');
    }
    const hung = 'If you close now, words typed in the last moments may be lost.';
    if (await secondChosen(win, 'Aven does not answer.', hung, 'Wait')) return true;
  }
}

/** A question whose safe answer comes first, and is what Escape means. True: "Close anyway". */
async function secondChosen(win: BrowserWindow, message: string, detail: string, safe: string): Promise<boolean> {
  // Asked from the sign by the clock, the window may be hidden: the question is about its words.
  if (!win.isVisible()) win.show();
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message,
    detail,
    buttons: [safe, 'Close anyway'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  return response === 1;
}
