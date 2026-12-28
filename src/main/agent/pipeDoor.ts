/* The door on this computer: a named pipe (a socket in the data folder elsewhere) that the server an AI app runs
   talks through. It listens only while "On this computer" is on. A call begins with each side showing that it knows
   the secret of this opening, which is never sent (`proof.ts`); a connection that cannot is closed and told nothing,
   as is one that sends too much or what is not a request. Nothing that goes over it is written down anywhere.

   Node gives a pipe Windows' own rights and takes no others: another person of the computer, or one on another, may
   come as far as the door. Without the secret they learn nothing there and can say nothing. */

import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { userInfo } from 'node:os';
import path from 'node:path';
import {
  ANSWER_MOST,
  DOOR_FILE,
  DOOR_VERSION,
  OLD_SECRET_FILE,
  REQUEST_MOST,
  SAID,
  SECRET_BYTES,
  SECRET_FILE,
  type DoorAnswer,
  type DoorFile,
  type DoorRequest,
} from '../../shared/agent/door';
import { eachLine, fresh, PROOF_MOST, proofOf, readHello, sameProof } from '../../shared/agent/proof';
import { writeWhole } from '../library/whole';

/** So many calls wait at once at the most. */
const AT_ONCE = 32;
/** A connection has so long to send its call, and so long to take its answer. */
const SENDING = 5000;
const TAKING = 60_000;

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
  private secret = Buffer.alloc(0);
  private pipe = '';

  constructor(private readonly options: PipeDoorOptions) {}

  private write(on: boolean): void {
    const file: DoorFile = {
      door: DOOR_VERSION,
      on,
      program: this.options.program,
      args: this.options.args,
      pipe: this.pipe,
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
    if (!on) this.close();
    else if (!this.server) {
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
    this.forget();
    this.secret = randomBytes(SECRET_BYTES);
    // On Windows the mode says nothing: the folder's own rights keep other people out, as they do for the library.
    writeFileSync(path.join(this.options.folder, SECRET_FILE), this.secret, { mode: 0o600, flag: 'wx' });
    // On Windows any program of the computer can see which pipes there are, and make one under a free name: a part that
    // is new at each opening keeps another from standing ready under the name before Aven does. One that takes the name
    // after Aven has let go of it cannot show that it knows the secret.
    const more = process.platform === 'win32' ? `-${randomBytes(8).toString('hex')}` : '';
    const pipe = pipeName(this.options.folder) + more;
    this.pipe = pipe;
    // A socket left by an Aven that was ended. Only one Aven runs on a data folder, so it is nobody's now.
    if (process.platform !== 'win32') rmSync(pipe, { force: true });
    const server = net.createServer((socket) => this.serve(socket));
    this.server = server;
    server.on('error', (e) => {
      if (this.server !== server) return;
      this.server = null;
      this.pipe = '';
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
    // Not from the last byte: a drip of them must not hold a place.
    const showing = setTimeout(() => socket.destroy(), SENDING);
    socket.on('close', () => clearTimeout(showing));

    const { secret, pipe } = this;
    const mine = fresh();
    let app: string | null = null;
    let known = false;
    let asked = false;
    eachLine(
      socket,
      () => (known ? REQUEST_MOST : PROOF_MOST),
      (line) => {
        if (asked) return;
        if (app === null) {
          app = readHello(line.toString('latin1'));
          if (app === null) return void socket.destroy();
          return void socket.write(`${mine} ${proofOf('aven', secret, pipe, app, mine)}\n`);
        }
        if (!known) {
          known = sameProof(line.toString('latin1'), proofOf('app', secret, pipe, app, mine));
          if (!known) return void socket.destroy();
          clearTimeout(showing);
          return void socket.setTimeout(SENDING, () => socket.destroy());
        }
        asked = true;
        let request: unknown;
        try {
          request = JSON.parse(line.toString('utf8'));
        } catch {
          return void socket.destroy();
        }
        if (!isRequest(request)) return void socket.destroy();
        // The action may wait for the owner to stop typing.
        socket.setTimeout(0);
        void this.reply(socket, request);
      },
      () => socket.destroy(),
    );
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

  /** The secret of the last opening, and that of the first door. */
  private forget(): void {
    for (const name of [SECRET_FILE, OLD_SECRET_FILE]) rmSync(path.join(this.options.folder, name), { force: true });
  }

  /** Nothing listens any more, and the small file names no pipe: whoever takes that name next is not Aven. */
  close(): void {
    this.server?.close();
    this.server = null;
    this.pipe = '';
    this.secret = Buffer.alloc(0);
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
    try {
      this.forget();
    } catch (e) {
      this.options.failed(e);
    }
    this.write(this.options.on());
  }
}
