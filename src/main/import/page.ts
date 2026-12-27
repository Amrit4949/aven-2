/* The hidden window of the reading page (src/read-page): opened for one job and closed after it. The words it is
   to read are not handed to it: it fetches them from here by a name, so that the main process never stands still
   for a long string. */

import { BrowserWindow } from 'electron';
import { randomUUID } from 'node:crypto';
import type { ReadPageCalls } from '../../shared/import/page';

/** Words that wait to be fetched by the reading page, by the name in their address. */
export const JOBS = new Map<string, string>();

export interface ReadingPage {
  file: ReadPageCalls['file'];
  note: (content: string) => ReturnType<ReadPageCalls['note']>;
  web: (html: string, url: string) => ReturnType<ReadPageCalls['web']>;
  close: () => void;
}

/** A page that does not answer is closed. */
const PATIENCE = 60_000;

export async function openReadingPage(parent: BrowserWindow | null): Promise<ReadingPage> {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 600,
    skipTaskbar: true,
    ...(parent ? { parent } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  const { webContents } = win;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (e) => e.preventDefault());
  const gone = new Promise<never>((_, fail) => {
    webContents.once('render-process-gone', () => fail(new Error('The reading page is gone')));
    webContents.once('destroyed', () => fail(new Error('The reading page is closed')));
  });
  gone.catch(() => undefined);
  const soon = <T>(work: Promise<T>): Promise<T> => {
    let timer: NodeJS.Timeout;
    const late = new Promise<never>((_, fail) => {
      timer = setTimeout(() => fail(new Error('The reading page did not answer')), PATIENCE);
    });
    return Promise.race([work, gone, late]).finally(() => clearTimeout(timer));
  };
  const close = () => {
    if (!win.isDestroyed()) win.destroy();
  };
  try {
    await soon(win.loadURL('aven://read-page/index.html'));
  } catch (e) {
    close();
    throw e;
  }
  const ask = async <T>(words: string, call: (job: string) => string): Promise<T> => {
    const id = randomUUID();
    JOBS.set(id, words);
    try {
      return (await soon(webContents.executeJavaScript(call(`aven://read-page/job/${id}`)))) as T;
    } finally {
      JOBS.delete(id);
    }
  };
  const as = (value: string) => JSON.stringify(value);
  return {
    file: (words, kind, name) => ask(words, (job) => `readPage.file(${as(job)}, ${as(kind)}, ${as(name)})`),
    note: (content) => ask(content, (job) => `readPage.note(${as(job)})`),
    web: (html, url) => ask(html, (job) => `readPage.web(${as(job)}, ${as(url)})`),
    close,
  };
}
