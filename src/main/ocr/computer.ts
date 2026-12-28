/* What reading pictures asks of this computer, through Electron. */

import { app, BrowserWindow, powerMonitor, utilityProcess } from 'electron';
import path from 'node:path';
import type { Computer, Reader } from './reading';
import type { Answer } from './talk';

/** The reader and all it needs lie outside `app.asar` in the installed app (scripts/installer.cjs). */
const entry = () =>
  path.join(app.getAppPath(), 'dist', 'ocr', 'reader.cjs').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

export const computer: Computer = {
  start(): Reader {
    // Nothing it prints is listened to: it must not be able to put a word of a picture into a log.
    const child = utilityProcess.fork(entry(), [], { serviceName: 'Aven picture reader', stdio: 'ignore' });
    return {
      send: (ask) => child.postMessage(ask),
      hear: (answer, gone) => {
        child.on('message', (a: Answer) => answer(a));
        child.once('exit', gone);
      },
      end: () => void child.kill(),
    };
  },
  idle: () => powerMonitor.getSystemIdleTime(),
  onBattery: () => powerMonitor.isOnBatteryPower(),
  /* In a window of its own that is on no screen: `nativeImage` does the same in the main process, and holds it for
     up to a second on such a picture, typed letters with it. */
  async smaller(id, dots) {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await win.loadURL('aven://look/'); // never the picture itself as a page: nothing in a file is run
      const png = (await win.webContents.executeJavaScript(`(${shrink})(${JSON.stringify(id)}, ${dots})`)) as
        string | null;
      return png ? Buffer.from(png, 'base64') : null;
    } catch {
      return null; // read as it is
    } finally {
      win.destroy();
    }
  },
};

/** Runs in that window, on its empty page. Answers PNG in base64. */
const shrink = `async (id, dots) => {
  const picture = Object.assign(new Image(), { src: '/file/' + id });
  await picture.decode();
  const part = Math.sqrt(dots / (picture.naturalWidth * picture.naturalHeight));
  if (part >= 1) return null;
  const width = Math.floor(picture.naturalWidth * part);
  const height = Math.floor(picture.naturalHeight * part);
  const canvas = new OffscreenCanvas(width, height);
  const draw = canvas.getContext('2d');
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(picture, 0, 0, width, height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}`;
