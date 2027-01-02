/* Starts the app: one window, one library, nothing else open to the outside. */

import {
  app,
  dialog,
  Menu,
  net,
  powerMonitor,
  powerSaveBlocker,
  protocol,
  safeStorage,
  session,
  shell,
  systemPreferences,
  type BrowserWindow,
  type WebContents,
} from 'electron';
import { existsSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { News } from '../shared/api';
import { About } from './about/about';
import { setUpAgent } from './agent/setup';
import { Gemini, serviceAddress } from './ai/gemini';
import { Helper } from './ai/helper';
import { openDoors } from './doors';
import { BackDoor } from './drive/backDoor';
import { RealDisk } from './drive/disk';
import { DriveDoor } from './drive/door';
import { Drive } from './drive/drive';
import { driveRoots } from './drive/place';
import { Files } from './files/files';
import { Clipping } from './import/clip';
import { Importing } from './import/door';
import { givenFiles } from './import/given';
import { JOBS, openReadingPage } from './import/page';
import { serveInParts } from './files/serve';
import { Keeper } from './keeper/keeper';
import { why } from './library/trouble';
import { computer } from './ocr/computer';
import { Exporting } from './export/export';
import { openPrintPage } from './print/page';
import { Printing } from './print/print';
import { Reading } from './ocr/reading';
import { readOldKey } from './old/key';
import { Old, oldFolder } from './old/old';
import { CannotRead } from './old/types';
import { computerLocker, Secrets, testLocker } from './secrets';
import { testFolder } from './testFolder';
import { guardMicrophone } from './voice/allow';
import { Voice } from './voice/voice';
import { openWindow, shown } from './window';
import { PLAIN } from '../shared/trouble';

const here = import.meta.dirname;

// The folder's name is fixed here, so a new name for the app can never move the library or meet the old app's folder.
const own = path.join(app.getPath('appData'), 'Aven 2');
// Tests, and only tests, point Aven at a folder of their own. A test may never open the real library.
app.setPath('userData', testFolder(process.env, own) ?? own);
// Chromium fetches a spelling word list as soon as a new folder is used. Aven asks the internet
// for nothing by itself, so the list is let go in the moment the session is made.
app.on('session-created', (made) => {
  made.setSpellCheckerLanguages([]);
  made.setSpellCheckerEnabled(false);
  // No page of any session may listen. The window's own session is told again below.
  guardMicrophone(
    made,
    () => false,
    () => true,
  );
});
protocol.registerSchemesAsPrivileged([
  { scheme: 'aven', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  // The address the old Aven had: its library can only be read by a page that seems to live there.
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/** A picture opened as a page, not shown in one, could run what is written in it (an SVG may hold a script): nothing in
    a file of the library runs, asks for anything, or counts as Aven's own page. */
const FILE_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";
/** An empty page at an address of its own, on which `shrink.ts` draws one picture. */
const LOOK = '<!doctype html><title>picture</title>';
const LOOK_CSP = "default-src 'none'; img-src 'self'";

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

let keeper: Keeper;
let old: Old;
let reading: Reading;
let drive: Drive;
let back: BackDoor;
let helper: Helper;
let voice: Voice;
let printing: Printing;
let exporting: Exporting;
let importing: Importing;
let clipping: Clipping;
let agent: ReturnType<typeof setUpAgent>;
let win: BrowserWindow | null = null;

/** Where Google Drive is looked for. A test names a folder of its own, and without one there is none: a test must never
    meet a real Drive. */
function whereDriveIs(): string[] {
  if (process.env.AVEN_PROFILE) return process.env.AVEN_DRIVES ? [path.resolve(process.env.AVEN_DRIVES)] : [];
  return driveRoots(homedir());
}
async function askForFolder(title: string, at: string | null): Promise<string | null> {
  const ask = { title, properties: ['openDirectory' as const], ...(at ? { defaultPath: at } : {}) };
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, ask) : dialog.showOpenDialog(ask));
  return canceled ? null : (filePaths[0] ?? null);
}
/** The system's dialog for files or a folder to bring in. */
async function askForFiles(kind: 'files' | 'folder', endings: string[]): Promise<string[] | null> {
  const ask = {
    title: kind === 'folder' ? 'Choose a folder to bring in' : 'Choose files to bring in',
    defaultPath: app.getPath('documents'),
    properties: kind === 'folder' ? ['openDirectory' as const] : ['openFile' as const, 'multiSelections' as const],
    ...(kind === 'files' ? { filters: [{ name: 'Notes, pictures and files', extensions: endings }] } : {}),
  };
  const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, ask) : dialog.showOpenDialog(ask));
  return canceled ? null : filePaths;
}
/** The computer's own lock. A test on Linux, which has none here, may stand one of its own in its place. */
function keyStore(): Secrets {
  const tests = process.env.AVEN_PROFILE && process.env.AVEN_TEST_LOCK && process.platform !== 'win32';
  const locker = tests ? testLocker() : computerLocker(safeStorage, process.platform);
  return new Secrets(path.join(app.getPath('userData'), 'secrets.json'), locker);
}
/** How long the helper waits for the next piece; a test may say less. */
const silence = () => (process.env.AVEN_PROFILE && Number(process.env.AVEN_AI_SILENCE)) || undefined;
/** The system's dialog for a new file, with a name ready in the folder of documents. */
async function askForSave(name: string, filter: { name: string; extensions: string[] }): Promise<string | null> {
  const ask = { defaultPath: path.join(app.getPath('documents'), name), filters: [filter] };
  const { canceled, filePath } = await (win ? dialog.showSaveDialog(win, ask) : dialog.showSaveDialog(ask));
  return canceled || !filePath ? null : filePath;
}
async function showFolder(folder: string): Promise<void> {
  const wrong = await shell.openPath(folder);
  if (wrong) throw new Error(wrong);
}

function serve(): void {
  protocol.handle('aven', async (request) => {
    const url = new URL(request.url);
    // Five pages live here: the window, and the hidden ones that lay old notes out (aven://old-page/), print notes
    // (aven://print/), read what is brought in (aven://read-page/) and draw a picture smaller (aven://look/).
    const page = ['old-page', 'print', 'read-page'].includes(url.hostname) ? url.hostname : 'app';
    const root = path.join(here, '..', page);
    const name = decodeURIComponent(url.pathname);
    if (page === 'read-page' && name.startsWith('/job/')) {
      const words = JOBS.get(name.slice(5));
      return words === undefined ? new Response('Not found', { status: 404 }) : new Response(words);
    }
    if (name.startsWith('/file/')) {
      // a picture, recording or video of the library: aven://app/file/<id>
      const info = keeper.current?.fileOf(name.slice(6));
      if (!info) return new Response('Not found', { status: 404 });
      const range = request.headers.get('range');
      // A player asks for parts, also of a file that was kept as one of no known kind before.
      const played = /^(audio|video)\//.test(info.mime) || (range && info.mime === 'application/octet-stream');
      if (played) return serveInParts(info.path, info.mime, range);
      const got = await net.fetch(pathToFileURL(info.path).href, { headers: request.headers });
      const headers = new Headers(got.headers);
      headers.set('Content-Security-Policy', FILE_CSP);
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(got.body, { status: got.status, headers });
    }
    if (url.hostname === 'look')
      return new Response(LOOK, { headers: { 'Content-Type': 'text/html', 'Content-Security-Policy': LOOK_CSP } });
    const file = path.join(root, name === '/' ? 'index.html' : name);
    if (!file.startsWith(root + path.sep) || !existsSync(file)) return new Response('Not found', { status: 404 });
    const answer = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(answer.headers);
    headers.set('Content-Security-Policy', CSP);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(answer.body, { status: answer.status, headers });
  });
}

/** The files on a command line, in the folder it was given in. */
const given = () => givenFiles(process.argv, process.cwd(), [app.getAppPath()]);

// A second start hands its files to the Aven that runs, and ends.
if (!app.requestSingleInstanceLock({ files: given() })) app.quit();
else {
  app.on('second-instance', (_event, argv, _cwd, data) => {
    if (win?.isMinimized()) win.restore();
    // Hidden while online: started again, it is wanted on the screen.
    if (win && !win.isVisible() && !argv.includes('--hidden')) win.show();
    win?.focus();
    const files = (data as { files?: unknown } | null)?.files;
    if (Array.isArray(files)) importing?.given(files.filter((f) => typeof f === 'string'));
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    agent?.close();
    printing?.stop();
    exporting?.stop();
    importing?.stop();
    clipping?.stop();
    helper?.stop();
    drive?.stop();
    back?.stop();
    reading?.stop();
    old?.stop();
    keeper?.close();
  });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // Aven's own keys only: no hidden reload, close or zoom keys
    keeper = new Keeper(app.getPath('userData'));
    const { rescue } = keeper;
    const tell = (news: News) => {
      if (win && !win.isDestroyed()) win.webContents.send('news', news);
    };
    old = new Old(
      app.getPath('userData'),
      () => keeper.use(),
      () => win,
      tell,
    );
    reading = new Reading(
      () => keeper.current,
      computer,
      (error) => keeper.failed(error),
    );
    // One for both: while a file of that folder does not answer, neither asks for another one there. Each that hangs
    // holds one of the four threads that read all files of the app.
    const disk = new RealDisk();
    drive = new Drive(
      () => keeper.current,
      (error) => keeper.failed(error),
      {},
      disk,
      computer.idle,
    );
    /** Folders that Aven never writes a copy or an export into, besides those it knows by what they hold. */
    const keepOut = () => ({
      own: [app.getPath('userData'), ...(app.isPackaged ? [path.dirname(app.getPath('exe'))] : [])],
      data: [oldFolder()].filter((f) => f !== null),
    });
    const copy = new DriveDoor({
      library: () => keeper.use(),
      drive,
      keepOut,
      roots: whereDriveIs,
      ask: askForFolder,
      show: showFolder,
      computer: hostname(),
      disk,
    });
    printing = new Printing({
      library: () => keeper.use(),
      open: () => openPrintPage(win),
      tell,
      ask: (name) => askForSave(name, { name: 'PDF', extensions: ['pdf'] }),
      keepOut,
      disk,
    });
    exporting = new Exporting({
      library: () => keeper.use(),
      ask: (title) => askForFolder(title, app.getPath('documents')),
      tell,
      keepOut,
      disk,
      work: path.join(app.getPath('userData'), 'ExportWork'),
      computer: hostname(),
      failed: (error) => keeper.failed(error),
    });
    back = new BackDoor({
      library: () => keeper.use(),
      drive,
      door: copy,
      work: path.join(app.getPath('userData'), 'BackWork'),
      tell,
    });
    /** Old notes and those of the Drive copy never come at the same time. */
    const alone = (other: { atWork: boolean }) => {
      if (other.atWork) throw new Error('Not allowed');
    };
    helper = new Helper({
      secrets: keyStore(),
      library: () => keeper.use(),
      // Through Chromium, which knows the computer's proxy, and where `quiet.mjs` sees every address.
      gemini: new Gemini(serviceAddress(process.env), (url, init) => net.fetch(url, init), silence()),
      tell,
      oldKey: () => {
        const folder = oldFolder();
        if (!folder) return Promise.reject(new CannotRead('none'));
        return readOldKey(folder);
      },
    });
    const files = new Files(
      app.getPath('userData'),
      () => keeper.use(),
      () => win,
      (id) => reading.added(id),
    );
    // Copies that were opened last time are not wanted any more.
    void files.emptyOpened().catch(() => undefined);
    void files.clearParts().catch(() => undefined);
    importing = new Importing({
      library: () => keeper.use(),
      files,
      page: () => openReadingPage(win),
      tell,
      choose: askForFiles,
      wrote: () => {
        reading.poke();
        drive.poke();
      },
      failed: (error) => keeper.failed(error),
    });
    importing.given(given());
    clipping = new Clipping({
      library: () => keeper.use(),
      files,
      page: () => openReadingPage(win),
      tell,
      wrote: () => {
        reading.poke();
        drive.poke();
      },
      env: process.env,
    });
    serve();
    agent = setUpAgent({
      library: () => keeper.use(),
      files,
      win: () => win,
      tell,
      wrote: () => {
        reading.poke();
        drive.poke();
      },
      failed: (error) => keeper.failed(error),
      folder: app.isPackaged ? path.join(process.resourcesPath, 'ai') : path.join(here, '..', 'ai'),
    });
    voice = new Voice(app.getPath('userData'), {
      library: () => keeper.use(),
      // A test may say that Windows says no.
      shut: () =>
        process.env.AVEN_PROFILE && process.env.AVEN_TEST_SHUT
          ? true
          : process.platform === 'win32' && systemPreferences.getMediaAccessStatus('microphone') === 'denied',
      // The screen stays on too. Asked only for the computer itself, Windows forgets it on a newer laptop (Modern
      // Standby) that runs on its battery, five minutes after it would have slept: in the middle of a class.
      stayAwake: () => {
        const id = powerSaveBlocker.start('prevent-display-sleep');
        return () => powerSaveBlocker.stop(id);
      },
    });
    // A computer that is put to sleep all the same: the window stops the recording and keeps it.
    powerMonitor.on('suspend', () => tell({ about: 'voice', what: 'suspend' }));
    const listening = (from: WebContents | null) => voice.listening && from !== null && from === win?.webContents;
    // Besides: to write the clipboard, and the full screen of a video, each for Aven's window alone.
    guardMicrophone(
      session.defaultSession,
      listening,
      (what, from) =>
        what === 'clipboard-sanitized-write' || (what === 'fullscreen' && from !== null && from === win?.webContents),
    );
    const about = new About({
      library: () => keeper.use(),
      folder: keeper.folder,
      troubles: keeper.troubles,
      drive: () => copy.state(),
      copies: () => keeper.copies(),
      licences: path.join(here, '..'),
    });
    openDoors(
      () => win,
      () => keeper.use(),
      {
        'about.state': () => about.state(),
        'about.copyFacts': () => about.copyFacts(),
        'about.licences': () => about.licences(),
        // The library is opened, and looked through if need be, only once the window can be seen.
        'library.state': async () => {
          await shown(win);
          return keeper.state();
        },
        'library.copies': () => keeper.copies(),
        'library.copyNow': () => keeper.copyNow(),
        'library.recover': async (name) => keeper.recover(name),
        'library.openFolder': () => showFolder(keeper.folder),
        'copy.list': (name, query) => keeper.copyList(name, query),
        'copy.read': (name, id) => keeper.copyRead(name, id),
        'copy.take': (name, id) => keeper.copyTake(name, id),
        'copy.close': () => keeper.closeLook(),
        'note.rescue': (noteId, notebookId, change) => rescue.keep(noteId, notebookId, change),
        'old.find': () => old.find(),
        'old.look': (from) => old.look(from),
        'old.bring': (leave) => {
          alone(back);
          alone(importing);
          return old.bring(leave);
        },
        'old.stop': () => old.stop(),
        'old.leave': () => old.leave(),
        'ink.waiting': () => old.waiting(),
        'ink.place': (again, open) => old.place(again, open),
        'drive.state': () => copy.state(),
        'drive.find': () => copy.find(),
        'drive.choose': (how) => copy.choose(how),
        'drive.turn': (on) => copy.turn(on === true),
        'drive.again': () => copy.again(),
        'drive.open': () => copy.open(),
        'drive.seen': () => copy.seen(),
        // A test names a folder where a Drive may be, and is not asked at each start without one.
        'back.offer': () =>
          process.env.AVEN_PROFILE && !process.env.AVEN_DRIVES ? { ask: false, found: false } : back.offer(),
        'back.look': (from) => back.look(from),
        'back.bring': async (ask) => {
          alone(old);
          alone(importing);
          const report = await back.bring(ask);
          reading.poke();
          drive.poke();
          return report;
        },
        'back.stop': () => back.stop(),
        'back.leave': () => back.leave(),
        'file.add': (bytes, name) => files.add(bytes, name),
        'file.pick': (kind) => files.pick(kind),
        'file.open': (id, name) => files.open(id, name),
        'file.save': (id, name) => files.save(id, name),
        'file.export': (bytes, name) => files.export(bytes, name),
        'clip.picture': (png, html) => files.copyPicture(png, html),
        'clip.paste': () => files.paste(),
        'web.picture': (url, atLeast) => files.webPicture(url, atLeast),
        'picture.words': (id) => reading.read(id),
        'ai.state': () => helper.state(),
        'ai.keep': (key) => helper.keep(key),
        'ai.forget': () => helper.forget(),
        'ai.old': () => helper.old(),
        'ai.models': () => helper.models(),
        'ai.ask': (ask) => helper.ask(ask),
        'ai.stop': (id) => helper.stop(String(id)),
        'voice.begin': (noteId, notebookId, name) => voice.begin(noteId, notebookId, name),
        'voice.add': (id, bytes) => voice.add(id, bytes),
        'voice.end': (id, seconds) => voice.end(String(id), seconds),
        'voice.keep': async (id) => {
          const kept = await voice.keep(id);
          if (kept.ok) drive.poke();
          return kept;
        },
        'voice.done': (id) => voice.done(id),
        'voice.left': () => voice.left(),
        'print.preview': (noteIds, options) => printing.preview(noteIds, options),
        'print.pdf': (noteIds, options) => printing.pdf(noteIds, options),
        'print.paper': (noteIds, options) => printing.paper(noteIds, options),
        'print.stop': () => printing.stop(),
        'export.markdown': (what) => exporting.markdown(what),
        'export.everything': () => exporting.everything(),
        'export.stop': () => exporting.stop(),
        'import.pick': (kind) => importing.pick(kind),
        'import.waiting': () => importing.waiting(),
        'import.look': () => importing.look(),
        'import.bring': (ask) => {
          alone(old);
          alone(back);
          return importing.bring(ask);
        },
        'import.stop': () => importing.stop(),
        'import.leave': () => importing.leave(),
        'web.read': (address) => clipping.read(address),
        'web.keep': (id, into) => clipping.keep(id, into),
        'web.stop': () => clipping.stop(),
        ...agent.calls,
      },
      (paths) => files.take(paths),
      (paths) => importing.offer(paths),
      {
        wrote: (call, args, result) => {
          rescue.wrote(call, args, result);
          // A note that was saved may hold a picture that just came in.
          reading.poke();
          drive.poke();
        },
        failed: (error) => keeper.failed(error),
      },
    );
    const show = () => {
      const staying = {
        keeps: agent.staying.keeps,
        hidden: () => {
          // A recording is not left running where nobody sees it: the window stops it and keeps it.
          if (voice.listening) tell({ about: 'voice', what: 'suspend' });
          agent.staying.hidden();
        },
      };
      // Started by Windows: only its sign by the clock, while it is online.
      win = openWindow(staying, process.argv.includes('--hidden') && staying.keeps());
      // A window that is gone or loaded anew records nothing any more.
      const deaf = () => {
        void voice.end();
        agent.deaf();
      };
      win.webContents.on('render-process-gone', deaf);
      win.webContents.on('did-start-navigation', (details) => {
        if (details.isMainFrame && !details.isSameDocument) deaf();
      });
      win.on('closed', () => {
        win = null;
        deaf();
        app.quit(); // the hidden page that reads old notes is a window too, and must not keep Aven running
      });
    };
    show();
    const daily = () => {
      const library = keeper.current;
      if (library && !library.hasBackupToday())
        library.backupNow().catch((e: unknown) => {
          keeper.failed(e);
          tell({ about: 'trouble', text: `The daily safety copy failed: ${PLAIN[why(e)]}.` });
        });
    };
    setTimeout(daily, 30_000);
    setInterval(daily, 3_600_000);
  });
}
