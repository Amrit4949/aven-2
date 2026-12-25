/* Runs beside the app tests and has nothing to do with Aven: writes 4 KB five times a second, waits until it is on
   the disk, and says when that took more than a second. A part that ran out of time in the same moment was waiting for
   the machine. Pauses of 300 ms and more are also noted in the file AVEN_DISK_LOG: the start of the app is given the
   time that the disk stood still, and nothing more (`startApp`). No other check is made softer by it. */
import { appendFileSync, closeSync, fsyncSync, openSync, writeSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch } from './app.mjs';

const clock = () => new Date().toISOString().slice(11, 19);
const dir = scratch();
const fd = openSync(path.join(dir, 'plain'), 'w');
let longest = 0;
const timer = setInterval(() => {
  const began = performance.now();
  writeSync(fd, Buffer.alloc(4096, 1), 0, 4096, 0);
  fsyncSync(fd);
  const ms = Math.round(performance.now() - began);
  longest = Math.max(longest, ms);
  if (ms >= 300 && process.env.AVEN_DISK_LOG) appendFileSync(process.env.AVEN_DISK_LOG, `${Date.now()} ${ms}\n`);
  if (ms > 1000) process.stdout.write(`the disk stood still for ${ms} ms, until ${clock()}\n`);
}, 200);
process.on('message', () => {
  clearInterval(timer);
  closeSync(fd);
  clean(dir);
  process.stdout.write(`a plain write beside the tests waited ${longest} ms at most\n`);
  process.disconnect();
});
