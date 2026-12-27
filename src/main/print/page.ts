/* The hidden window of the print page (src/print). It is opened for one job and closed after it, also when the
   job is stopped. The app's own window is never printed: what stands in a box that scrolls would be cut off. */

import { BrowserWindow } from 'electron';
import type { PrintPageCalls } from '../../shared/print';

/** What a job needs of the page. A test may put another one in its place. */
export interface PageOfPrint {
  call: <K extends keyof PrintPageCalls>(name: K, ...args: Parameters<PrintPageCalls[K]>) => Promise<void>;
  pdf: () => Promise<Uint8Array>;
  /** The system's dialog for a printer. False: nothing was printed. */
  paper: () => Promise<boolean>;
  close: () => void;
}

/** A page that does not answer is closed. A whole notebook may take minutes to be made into pages. */
const PATIENCE = 60_000;
const LONG = 15 * 60_000;

export async function openPrintPage(parent: BrowserWindow | null): Promise<PageOfPrint> {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 1100,
    useContentSize: true,
    skipTaskbar: true,
    ...(parent ? { parent } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  const { webContents } = win;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (e) => e.preventDefault());
  const gone = new Promise<never>((_, fail) => {
    webContents.once('render-process-gone', () => fail(new Error('The print page is gone')));
    webContents.once('destroyed', () => fail(new Error('The print page is closed')));
  });
  gone.catch(() => undefined);
  const soon = <T>(work: Promise<T>, patience = PATIENCE): Promise<T> => {
    let timer: NodeJS.Timeout;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error('The print page did not answer')), patience);
    });
    return Promise.race([work, gone, late]).finally(() => clearTimeout(timer));
  };
  const close = () => {
    if (!win.isDestroyed()) win.destroy();
  };
  try {
    await soon(win.loadURL('aven://print/index.html'));
    webContents.setZoomFactor(1);
  } catch (e) {
    close();
    throw e;
  }
  return {
    call: async (name, ...args) => {
      const words = args.map((a) => JSON.stringify(a)).join(',');
      await soon(webContents.executeJavaScript(`Promise.resolve(printPage.${name}(${words})).then(() => true)`));
    },
    pdf: () =>
      soon(
        webContents.printToPDF({
          pageSize: 'A4',
          printBackground: true,
          preferCSSPageSize: true,
          generateTaggedPDF: true,
          generateDocumentOutline: true,
        }),
        LONG,
      ),
    // The system's dialog may stand open for as long as the person likes. A page that is closed ends the wait.
    paper: () =>
      Promise.race([
        new Promise<boolean>((done) => {
          webContents.print({ silent: false, printBackground: true }, (success) => done(success));
        }),
        gone,
      ]),
    close,
  };
}
