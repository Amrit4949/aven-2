/* The process that reads the words in pictures. It reads one picture at a time, asks nothing of the internet, and
   writes nothing anywhere: what it read goes back to the main process, and its memory is given back when the main
   process ends it. */

import { readFileSync } from 'node:fs';
import net from 'node:net';
import { constants, setPriority } from 'node:os';
import path from 'node:path';
import { createWorker, type Page, type Worker } from 'tesseract.js';
import { askAgain, withNumerals, type ReadLine } from '../../shared/ocr/numerals';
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
const BOTH = 'eng+hin';
const ready = createWorker(BOTH, 1, {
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

const linesOf = (page: Page): ReadLine[] =>
  (page.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((part) => part.lines));

/** The words of one picture. One with Hindi on it, and something there that may be a Hindi number, is read again in
    Hindi alone, by the same worker: a second one would hold as much memory again. */
async function read(worker: Worker, picture: Buffer): Promise<{ text: string; sure: number }> {
  const { data } = await worker.recognize(picture, {}, { text: true, blocks: true });
  const first = { text: data.text, sure: data.confidence };
  const lines = linesOf(data);
  if (!askAgain(lines)) return first;
  try {
    await worker.reinitialize('hin');
    const again = await worker.recognize(picture, {}, { text: false, blocks: true });
    return { ...first, text: withNumerals(lines, linesOf(again.data)) };
  } catch {
    return first; // what the first reading gave is not lost for the second
  } finally {
    // If this fails the reader can read nothing more in English: it ends, and is started anew.
    await worker.reinitialize(BOTH).catch(() => process.exit(1));
  }
}

process.parentPort.on('message', ({ data }: { data: Ask }) => {
  void ready.then(async (worker) => {
    try {
      // Always the bytes: a name would be fetched if it looked like a web address.
      const picture = data.bytes ? Buffer.from(data.bytes) : readFileSync(data.file);
      tell({ id: data.id, ...(await read(worker, picture)) });
    } catch {
      tell({ id: data.id, failed: true });
    }
  });
});
