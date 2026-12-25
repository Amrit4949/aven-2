/* What reading pictures asks of this computer, through Electron. */

import { app, nativeImage, powerMonitor, utilityProcess } from 'electron';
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
  smaller(file, dots) {
    const picture = nativeImage.createFromPath(file);
    if (picture.isEmpty()) return null;
    const { width, height } = picture.getSize();
    const part = Math.sqrt(dots / (width * height));
    if (part >= 1) return null;
    return picture.resize({ width: Math.floor(width * part), quality: 'good' }).toPNG();
  },
};
