/* The one window: how it looks, where it may go, and how it closes. */

import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const DEV = process.env.AVEN_DEV_URL;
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

export function openWindow(): BrowserWindow {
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
  if (full) win.maximize();
  win.once('ready-to-show', () => win.show());
  void win.loadURL(DEV ?? 'aven://app/');

  // The window shows Aven and nothing else; a web address opens in the browser.
  const outside = (url: string) => {
    if (/^(https?:|mailto:)/i.test(url)) void shell.openExternal(url);
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    outside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== DEV && !url.startsWith('aven://app/')) {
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

  // Closing waits for the last words to be saved, but never longer than four seconds.
  let ready = false;
  win.on('close', (e) => {
    writeFileSync(statePath(), JSON.stringify({ ...win.getNormalBounds(), full: win.isMaximized(), theme: now }));
    if (ready) return;
    e.preventDefault();
    const go = () => {
      ready = true;
      win.close();
    };
    const late = setTimeout(go, 4000);
    ipcMain.once('flushed', () => {
      clearTimeout(late);
      go();
    });
    win.webContents.send('flush');
  });
  return win;
}
