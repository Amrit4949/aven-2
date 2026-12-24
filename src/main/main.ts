/* Starts the app: one window, one library, nothing else open to the outside. */

import { app, Menu, net, protocol, session, shell, type BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { News } from '../shared/api';
import { openDoors } from './doors';
import { Rescue } from './keeper/rescue';
import { Library } from './library/library';
import { why } from './library/trouble';
import { openWindow } from './window';
import { PLAIN } from '../shared/trouble';

const here = import.meta.dirname;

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
    const rescue = new Rescue(library.folder);
    let back = rescue.bringBack(library).back;
    openDoors(
      () => win,
      () => library,
      {
        'library.state': () => {
          const state = { ok: true as const, back };
          back = 0; // said once
          return state;
        },
        'library.openFolder': () => void shell.openPath(library.folder),
        'note.rescue': (noteId, notebookId, change) => rescue.keep(noteId, notebookId, change),
      },
      (call, args, result) => rescue.wrote(call, args, result),
    );
    const show = () => {
      win = openWindow({
        begin: () => {
          rescue.failed = false;
        },
        keptAside: () => !rescue.failed,
      });
      win.on('closed', () => {
        win = null;
      });
    };
    show();
    const tell = (news: News) => win?.webContents.send('news', news);
    const copy = () => {
      if (!library.hasBackupToday())
        library
          .backupNow()
          .catch((e: unknown) => tell({ about: 'trouble', text: `The daily safety copy failed: ${PLAIN[why(e)]}.` }));
    };
    setTimeout(copy, 30_000);
    setInterval(copy, 3_600_000);
  });
}
