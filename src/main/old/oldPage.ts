/* The hidden page on which an old note is laid out as the old app did (src/old-page). It is opened for one run
   and closed after it. It can only show the note it is given and the pictures of the library. */

import { BrowserWindow, screen } from 'electron';
import type { OldPageCalls, OldPageJob, Placed } from '../../shared/ink/oldPage';

/** What a run needs of the page. A test may put another one in its place. */
export interface PageOfOld {
  place: (job: OldPageJob) => Promise<Placed>;
  /** Pictures of the page with its strokes: of all of them, or only of those that found no place. */
  pictures: (all: boolean) => Promise<{ bytes: Uint8Array; width: number; height: number }[]>;
  close: () => void;
}

const WIDTH = 1600;
const HEIGHT = 1000;
/** A picture of the old page is no higher than this many dots. */
const PIECE = 1400;
/** A page that does not answer is closed, and the note waits for another time. */
const PATIENCE = 60_000;

export async function openOldPage(): Promise<PageOfOld> {
  const win = new BrowserWindow({
    show: false,
    width: WIDTH,
    height: HEIGHT,
    useContentSize: true,
    frame: false,
    skipTaskbar: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // Drawn into memory. A window that is only hidden draws nothing when it is asked for a picture, or answers
      // with the one before. The scale is that of the screen, where the old Aven laid its pages out too.
      offscreen: { deviceScaleFactor: screen.getPrimaryDisplay().scaleFactor },
    },
  });
  const { webContents } = win;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (e) => e.preventDefault());
  const died = new Promise<never>((_, fail) => {
    webContents.once('render-process-gone', () => fail(new Error('The hidden page is gone')));
    webContents.once('destroyed', () => fail(new Error('The hidden page is closed')));
  });
  died.catch(() => undefined);
  const soon = <T>(work: Promise<T>): Promise<T> => {
    let timer: NodeJS.Timeout;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error('The hidden page did not answer')), PATIENCE);
    });
    return Promise.race([work, died, late]).finally(() => clearTimeout(timer));
  };
  const call = <K extends keyof OldPageCalls>(name: K, ...args: Parameters<OldPageCalls[K]>) =>
    soon(
      webContents.executeJavaScript(`oldPage.${name}(${args.map((a) => JSON.stringify(a)).join(',')})`) as Promise<
        Awaited<ReturnType<OldPageCalls[K]>>
      >,
    );
  try {
    await soon(win.loadURL('aven://old-page/index.html'));
    webContents.setZoomFactor(1);
    webContents.debugger.attach();
  } catch (e) {
    win.destroy();
    throw e;
  }
  return {
    place: (job) => call('place', job),
    pictures: async (all) => {
      const out: Awaited<ReturnType<PageOfOld['pictures']>> = [];
      const dots = await soon(webContents.executeJavaScript('devicePixelRatio') as Promise<number>);
      for (const piece of await call('cut', all, Math.floor(PIECE / dots))) {
        // Unlike `capturePage`, this draws the piece first, and it may be bigger than the window or the screen.
        const { data } = (await soon(
          webContents.debugger.sendCommand('Page.captureScreenshot', {
            // Packing it tighter would hold up the main process for more than 50 ms.
            format: 'png',
            optimizeForSpeed: true,
            captureBeyondViewport: true,
            clip: { ...piece, scale: 1 },
          }),
        )) as { data: string };
        const bytes = new Uint8Array(Buffer.from(data, 'base64'));
        if (!bytes.length) throw new Error('The hidden page could not be drawn');
        out.push({ bytes, width: Math.round(piece.width * dots), height: Math.round(piece.height * dots) });
      }
      return out;
    },
    close: () => win.destroy(),
  };
}
