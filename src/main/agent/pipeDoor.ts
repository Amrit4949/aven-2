/* The door on this computer: a named pipe (a socket in the data folder elsewhere) that the server an AI app runs
   talks through. It listens only while "On this computer" is on. A call starts with the secret of this opening; a
   connection that has not the right one is closed at once and answered nothing, as is one that sends too much or
   what is not a request. Nothing that goes over it is written down anywhere. */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { userInfo } from 'node:os';
import path from 'node:path';
import {
  ANSWER_MOST,
  DOOR_FILE,
  DOOR_VERSION,
  REQUEST_MOST,
  SAID,
  SECRET_BYTES,
  SECRET_FILE,
  type DoorAnswer,
  type DoorFile,
  type DoorRequest,
} from '../../shared/agent/door';
import { writeWhole } from '../library/whole';

/** So many calls wait at once at the most. */
const AT_ONCE = 16;
/** A connection has so long to send its call, and so long to take its answer. */
const SENDING = 5000;
const TAKING = 60_000;
/** The secret as it stands at the head of a call: 64 signs and a new line. */
const HEAD = SECRET_BYTES * 2 + 1;

/** The name is this person's own, and says nothing of them. */
export function pipeName(folder: string, platform: NodeJS.Platform = process.platform): string {
  if (platform !== 'win32') return path.join(folder, 'ai.sock');
  const mark = createHash('sha256').update(`${userInfo().username}\0${folder}`).digest('hex').slice(0, 32);
  return `\\\\.\\pipe\\aven-${mark}`;
}

export interface PipeDoorOptions {
  /** Aven's data folder. */
  folder: string;
  /** How Aven is started, for the small file. */
  program: string;
  args: string[];
  /** "On this computer" is switched on. */
  on: () => boolean;
  answer: (request: DoorRequest) => Promise<DoorAnswer>;
  failed: (error: unknown) => void;
}

const isRequest = (r: unknown): r is DoorRequest => {
  if (typeof r !== 'object' || r === null || Array.isArray(r)) return false;
  const { door, app, name, input } = r as Record<string, unknown>;
  return (
    Number.isInteger(door) &&
    typeof app === 'string' &&
    typeof name === 'string' &&
    (input === undefined || (typeof input === 'object' && input !== null && !Array.isArray(input)))
  );
};

export class PipeDoor {
  private server: net.Server | null = null;
  private sockets = new Set<net.Socket>();
  private head = Buffer.alloc(0);
  private pipe = '';

  constructor(private readonly options: PipeDoorOptions) {}

  private write(on: boolean): void {
    const file: DoorFile = {
      door: DOOR_VERSION,
      on,
      program: this.options.program,
      args: this.options.args,
      pipe: this.pipe || pipeName(this.options.folder),
    };
    try {
      writeWhole(path.join(this.options.folder, DOOR_FILE), JSON.stringify(file));
    } catch (e) {
      this.options.failed(e);
    }
  }

  /** At each start and each switch: opens or closes as the switch says, and writes the small file anew. */
  set(): void {
    const on = this.options.on();
    if (!on) {
      this.close();
      this.write(false);
    } else if (!this.server) {
      try {
        this.open();
      } catch (e) {
        this.options.failed(e);
        this.write(true);
      }
    }
  }

  /** A new secret for each opening, in a file of this person's own, before anything listens. */
  private open(): void {
    const secret = randomBytes(SECRET_BYTES);
    const file = path.join(this.options.folder, SECRET_FILE);
    rmSync(file, { force: true });
    writeFileSync(file, secret, { mode: 0o600, flag: 'wx' });
    this.head = Buffer.from(`${secret.toString('hex')}\n`);
    // On Windows any program of the computer can see which pipes there are: a part that is new at each opening keeps
    // another from standing ready under the name before Aven does.
    const more = process.platform === 'win32' ? `-${randomBytes(8).toString('hex')}` : '';
    const pipe = pipeName(this.options.folder) + more;
    this.pipe = pipe;
    // A socket left by an Aven that was ended. Only one Aven runs on a data folder, so it is nobody's now.
    if (process.platform !== 'win32') rmSync(pipe, { force: true });
    const server = net.createServer((socket) => this.serve(socket));
    this.server = server;
    server.on('error', (e) => {
      if (this.server === server) this.server = null;
      this.options.failed(e);
      this.write(true);
    });
    server.listen(pipe, () => {
      try {
        if (process.platform !== 'win32') chmodSync(pipe, 0o600);
      } catch (e) {
        this.options.failed(e);
      }
      if (this.server === server) this.write(true);
    });
  }

  private serve(socket: net.Socket): void {
    if (this.sockets.size >= AT_ONCE) return void socket.destroy();
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    socket.setTimeout(SENDING, () => socket.destroy());

    let parts: Buffer[] = [];
    let size = 0;
    let known = false;
    let asked = false;
    socket.on('data', (data: Buffer) => {
      if (asked) return;
      let piece: Buffer = data;
      if (!known) {
        parts.push(data);
        const start = Buffer.concat(parts);
        if (start.length < HEAD) {
          if (start.includes(10)) socket.destroy();
          return;
        }
        if (!timingSafeEqual(start.subarray(0, HEAD), this.head)) return void socket.destroy();
        known = true;
        parts = [];
        piece = start.subarray(HEAD);
      }
      const end = piece.indexOf(10);
      parts.push(end < 0 ? piece : piece.subarray(0, end));
      size += end < 0 ? piece.length : end;
      if (size > REQUEST_MOST) return void socket.destroy();
      if (end < 0) return;
      asked = true;
      let request: unknown;
      try {
        request = JSON.parse(Buffer.concat(parts).toString('utf8'));
      } catch {
        return void socket.destroy();
      }
      parts = [];
      if (!isRequest(request)) return void socket.destroy();
      // The action may wait for the owner to stop typing.
      socket.setTimeout(0);
      void this.reply(socket, request);
    });
  }

  private async reply(socket: net.Socket, request: DoorRequest): Promise<void> {
    let line: string;
    try {
      line = JSON.stringify(await this.options.answer(request));
      if (Buffer.byteLength(line) > ANSWER_MOST) line = JSON.stringify({ ok: false, said: SAID.largeAnswer });
    } catch (e) {
      this.options.failed(e);
      line = JSON.stringify({ ok: false, said: SAID.failed });
    }
    if (socket.destroyed) return;
    socket.setTimeout(TAKING, () => socket.destroy());
    socket.end(`${line}\n`);
  }

  close(): void {
    this.server?.close();
    this.server = null;
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
  }
}
