/* Starts the app: one window, one library, nothing else open to the outside. */

import { app, BrowserWindow, ipcMain, Menu, nativeTheme, net, protocol, session, shell } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIBRARY_CALLS, type LibraryCall } from '../shared/api';
import { Library } from './library/library';

const here = import.meta.dirname;
const DEV = process.env.AVEN_DEV_URL;
const GROUND = { light: '#f5f5f4', paper: '#efede9', dark: '#131312' } as const;
const TEXT = { light: '#1d1d1f', paper: '#201e1d', dark: '#f2f0ee' } as const;
type Theme = keyof typeof GROUND;

// Tests, and only tests, point Aven at a folder of their own. A test may never open the real library.
if (process.env.AVEN_PROFILE) app.setPath('userData', path.resolve(process.env.AVEN_PROFILE));
// The folder's name is fixed here, so a new name for the app can never move the library or meet the old app's folder.
else app.setPath('userData', path.join(app.getPath('appData'), 'Aven 2'));
// Chromium fetches a spelling word list as soon as a new folder is used. Aven asks the internet
// for nothing by itself, so the list is let go in the moment the session is made.
app.on('session-created', (made) => {
  made.setSpellCheckerLanguages([]);
  made.setSpellCheckerEnabled(false);
});
protocol.registerSchemesAsPrivileged([
  { scheme: 'aven', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

let library: Library;
let win: BrowserWindow | null = null;

function serve(): void {
  const root = path.join(here, '..', 'app');
  protocol.handle('aven', async (request) => {
    const url = new URL(request.url);
    const name = decodeURIComponent(url.pathname);
    if (name.startsWith('/file/')) {
      // a picture or recording of the library: aven://app/file/<id>
      const info = library.fileOf(name.slice(6));
      if (!info) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(info.path).href, { headers: request.headers });
    }
    const file = path.join(root, name === '/' ? 'index.html' : name);
    if (!file.startsWith(root + path.sep) || !existsSync(file)) return new Response('Not found', { status: 404 });
    const answer = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(answer.headers);
    headers.set('Content-Security-Policy', CSP);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(answer.body, { status: answer.status, headers });
  });
}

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

function openWindow(): void {
  const { theme, full, ...place } = windowState();
  let now: Theme = theme;
  win = new BrowserWindow({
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
  win.once('ready-to-show', () => win?.show());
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
    win?.setTitleBarOverlay({ color: GROUND[next], symbolColor: TEXT[next], height: 40 });
    win?.setBackgroundColor(GROUND[next]);
  };
  ipcMain.removeAllListeners('theme');
  ipcMain.on('theme', onTheme);

  // Closing waits for the last words to be saved, but never longer than four seconds.
  let ready = false;
  win.on('close', (e) => {
    if (win)
      writeFileSync(statePath(), JSON.stringify({ ...win.getNormalBounds(), full: win.isMaximized(), theme: now }));
    if (ready) return;
    e.preventDefault();
    const go = () => {
      ready = true;
      win?.close();
    };
    const late = setTimeout(go, 4000);
    ipcMain.once('flushed', () => {
      clearTimeout(late);
      go();
    });
    win?.webContents.send('flush');
  });
  win.on('closed', () => {
    win = null;
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => library?.close());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // Aven's own keys only: no hidden reload, close or zoom keys
    library = new Library(path.join(app.getPath('userData'), 'Library'));
    serve();
    session.defaultSession.setPermissionRequestHandler((_w, what, answer) =>
      answer(what === 'media' || what === 'clipboard-sanitized-write'),
    );
    ipcMain.handle('library', (event, name: LibraryCall, args: unknown[]) => {
      if (event.senderFrame !== win?.webContents.mainFrame || !LIBRARY_CALLS.includes(name) || !Array.isArray(args))
        throw new Error('Not allowed');
      return (library[name] as (...a: unknown[]) => unknown).apply(library, args);
    });
    openWindow();
    const copy = () => {
      if (!library.hasBackupToday())
        library
          .backupNow()
          .catch((e: Error) => win?.webContents.send('trouble', `The daily safety copy failed: ${e.message}`));
    };
    setTimeout(copy, 30_000);
    setInterval(copy, 3_600_000);
  });
}
