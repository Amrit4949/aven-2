/* The process that reads the words in pictures. It reads one picture at a time, asks nothing of the internet, and
   writes nothing anywhere: what it read goes back to the main process, and its memory is given back when the main
   process ends it. */

import { readFileSync } from 'node:fs';
import net from 'node:net';
import { constants, setPriority } from 'node:os';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import type { Answer, Ask } from './talk';

const here = __dirname;
const tell = (answer: Answer) => process.parentPort.postMessage(answer);

// Shut off from the network before the library is used. The thread that does the reading shuts itself off too.
const offline = () => {
  throw new Error('The picture reader has no internet');
};
net.Socket.prototype.connect = offline;
globalThis.fetch = offline;

// Reading waits for everything else the computer does. The reading thread is started after this and inherits it.
try {
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
} catch {
  // A computer that will not allow it reads all the same.
}

// Every part it needs lies beside this file. Left unsaid, the library would fetch them from the web.
const ready = createWorker(['eng', 'hin'], 1, {
  langPath: path.join(here, 'lang'),
  workerPath: path.join(here, 'worker.cjs'),
  gzip: true,
  cacheMethod: 'none',
  // Without these, the library prints, and throws from where nothing can catch it.
  errorHandler: () => undefined,
  logger: () => undefined,
});
ready.then(
  () => tell({ ready: true }),
  () => process.exit(1),
);

process.parentPort.on('message', ({ data }: { data: Ask }) => {
  void ready.then(async (worker) => {
    try {
      // Always the bytes: a name would be fetched if it looked like a web address.
      const picture = data.bytes ? Buffer.from(data.bytes) : readFileSync(data.file);
      const { data: read } = await worker.recognize(picture);
      tell({ id: data.id, text: read.text, sure: read.confidence });
    } catch {
      tell({ id: data.id, failed: true });
    }
  });
});
