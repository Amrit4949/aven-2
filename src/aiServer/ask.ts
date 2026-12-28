/* One call to Aven over its pipe, from the server that an AI app runs: the small file in Aven's data folder says
   whether the door is on and where it is, and Aven is started if it does not run. The secret is read from its file
   for each call. Nothing here writes a word anywhere. */

import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import {
  ANSWER_MOST,
  DATA_NAME,
  DOOR_FILE,
  SAID,
  SECRET_BYTES,
  SECRET_FILE,
  type DoorAnswer,
  type DoorFile,
  type DoorRequest,
} from '../shared/agent/door';

/** So long Aven may take to start and open its door. */
export const START_WAIT = 30_000;
/** So long it may take to answer: a change waits for the owner to stop typing. */
const ANSWER_WAIT = 90_000;

/** Where Aven keeps its data, as Aven itself finds it. A test names a folder of its own. */
export function dataFolder(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): string {
  if (env.AVEN_PROFILE) return path.resolve(env.AVEN_PROFILE);
  const base =
    platform === 'win32'
      ? env.APPDATA || path.join(homedir(), 'AppData', 'Roaming')
      : platform === 'darwin'
        ? path.join(homedir(), 'Library', 'Application Support')
        : env.XDG_CONFIG_HOME || path.join(homedir(), '.config');
  return path.join(base, DATA_NAME);
}

/** The environment Aven is started in: without what the AI app may have set that changes how a program runs, above
    all what would make Aven start as plain Node. */
export function cleanEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !/^(ELECTRON_|NODE_|npm_)/i.test(name)));
}

function readDoor(folder: string): DoorFile | null {
  try {
    const d = JSON.parse(readFileSync(path.join(folder, DOOR_FILE), 'utf8')) as Partial<DoorFile>;
    const whole = typeof d.program === 'string' && typeof d.pipe === 'string' && Array.isArray(d.args);
    return whole ? (d as DoorFile) : null;
  } catch {
    return null;
  }
}

const connect = (pipe: string): Promise<net.Socket | null> =>
  new Promise((done) => {
    const socket = net.connect(pipe);
    socket.once('connect', () => done(socket));
    socket.once('error', () => done(null));
  });

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const no = (said: string): DoorAnswer => ({ ok: false, said });

/** Starts Aven on its own and waits for its door. Null: it is there; else what to tell the app. */
async function start(folder: string): Promise<string | null> {
  const door = readDoor(folder);
  if (!door || !existsSync(door.program)) return SAID.notFound;
  const child = spawn(door.program, door.args, {
    detached: true,
    stdio: 'ignore',
    env: cleanEnv(process.env),
    cwd: path.dirname(door.program),
  });
  let broken = false;
  child.on('error', () => {
    broken = true;
  });
  child.unref();
  for (const end = Date.now() + START_WAIT; Date.now() < end && !broken;) {
    await pause(250);
    const now = readDoor(folder);
    if (now && !now.on) return SAID.off;
    const socket = now ? await connect(now.pipe) : null;
    if (socket) {
      socket.destroy();
      return null;
    }
  }
  return broken ? SAID.notFound : SAID.notStarted;
}

/** One start for all the calls that wait for it. */
let starting: Promise<string | null> | null = null;

function send(socket: net.Socket, folder: string, request: DoorRequest): Promise<DoorAnswer> {
  return new Promise((done) => {
    const parts: Buffer[] = [];
    let size = 0;
    const end = (answer: DoorAnswer) => {
      socket.destroy();
      done(answer);
    };
    socket.on('error', () => end(no(SAID.refused)));
    socket.on('close', () => end(no(SAID.refused)));
    socket.setTimeout(ANSWER_WAIT, () => end(no(SAID.refused)));
    socket.on('data', (data: Buffer) => {
      const at = data.indexOf(10);
      parts.push(at < 0 ? data : data.subarray(0, at));
      size += data.length;
      if (size > ANSWER_MOST + 1) return end(no(SAID.largeAnswer));
      if (at < 0) return;
      try {
        end(JSON.parse(Buffer.concat(parts).toString('utf8')) as DoorAnswer);
      } catch {
        end(no(SAID.failed));
      }
    });
    let secret: Buffer;
    try {
      secret = readFileSync(path.join(folder, SECRET_FILE));
    } catch {
      return end(no(SAID.refused));
    }
    if (secret.length !== SECRET_BYTES) return end(no(SAID.refused));
    socket.write(`${secret.toString('hex')}\n${JSON.stringify(request)}\n`);
  });
}

/** One call. Never tried a second time once it was sent: a change may have been made though no answer came. */
export async function ask(folder: string, request: DoorRequest): Promise<DoorAnswer> {
  let door = readDoor(folder);
  if (!door) return no(SAID.notFound);
  // Off: Aven is not started for it.
  if (!door.on) return no(SAID.off);
  let socket = await connect(door.pipe);
  if (!socket) {
    starting ??= start(folder).finally(() => {
      starting = null;
    });
    const why = await starting;
    if (why) return no(why);
    door = readDoor(folder);
    socket = door ? await connect(door.pipe) : null;
    if (!socket) return no(SAID.notStarted);
  }
  return send(socket, folder, request);
}
