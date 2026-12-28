/* One call to Aven over its pipe, from the server that an AI app runs: the small file in Aven's data folder says
   whether the door is on and where it is, and Aven is started if it does not run. The secret is read from its file
   for each call and never sent. What answers at the pipe but cannot show that it knows the secret is not Aven: it is
   told nothing, and Aven is started as if nobody had answered. Nothing here writes a word anywhere. */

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
import { eachLine, fresh, hello, PROOF_MOST, proofOf, readShown, sameProof } from '../shared/agent/proof';

/** So long Aven may take to start and open its door. */
export const START_WAIT = 30_000;
/** So long it may take to answer: a change waits for the owner to stop typing. */
const ANSWER_WAIT = 90_000;
/** So long what answers at the pipe may take to show that it is Aven. */
const PROOF_WAIT = 5000;
/** So often Aven is started again where the one just started has ended at once. */
const MORE_STARTS = 3;
/** An app may ask for many things at once: so many go to Aven at a time, the rest wait here. */
const AT_ONCE = 8;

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

/** Aven, once it has shown that it knows the secret: takes one request. */
type Known = (request: DoorRequest) => Promise<DoorAnswer>;

function secretOf(folder: string): Buffer | null {
  try {
    const secret = readFileSync(path.join(folder, SECRET_FILE));
    return secret.length === SECRET_BYTES ? secret : null;
  } catch {
    return null;
  }
}

/** Null: nobody is there, or it is not Aven. */
function knock(folder: string): Promise<Known | null> {
  const pipe = readDoor(folder)?.pipe;
  const secret = secretOf(folder);
  if (!pipe || !secret) return Promise.resolve(null);
  return new Promise((done) => {
    const mine = fresh();
    const socket = net.connect(pipe);
    let known = false;
    let answered: ((answer: DoorAnswer) => void) | null = null;
    /** Also after Aven is known: no answer came, and none will. */
    const lost = (said: string = SAID.refused) => {
      clearTimeout(timer);
      socket.destroy();
      if (known) answered?.(no(said));
      else done(null);
    };
    const timer = setTimeout(lost, PROOF_WAIT);
    socket.once('connect', () => socket.write(`${hello(mine)}\n`));
    socket.on('error', () => lost());
    socket.on('close', () => lost());
    eachLine(
      socket,
      () => (known ? ANSWER_MOST : PROOF_MOST),
      (line) => {
        if (known) {
          socket.destroy();
          try {
            answered?.(JSON.parse(line.toString('utf8')) as DoorAnswer);
          } catch {
            answered?.(no(SAID.failed));
          }
          return;
        }
        const shown = readShown(line.toString('latin1'));
        if (!shown || !sameProof(shown.proof, proofOf('aven', secret, pipe, mine, shown.aven))) return lost();
        known = true;
        clearTimeout(timer);
        done(
          (request) =>
            new Promise((end) => {
              answered = end;
              if (socket.destroyed) return end(no(SAID.refused));
              socket.setTimeout(ANSWER_WAIT, () => lost());
              socket.write(`${proofOf('app', secret, pipe, mine, shown.aven)}\n${JSON.stringify(request)}\n`);
            }),
        );
      },
      () => lost(SAID.largeAnswer),
    );
  });
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const no = (said: string): DoorAnswer => ({ ok: false, said });

/** Starts Aven on its own and waits for its door. Null: it is there; else what to tell the app. */
async function start(folder: string, wait: number): Promise<string | null> {
  const door = readDoor(folder);
  if (!door || !existsSync(door.program)) return SAID.notFound;
  let broken = false;
  let gone = 0;
  const open = () => {
    gone = 0;
    const child = spawn(door.program, door.args, {
      detached: true,
      stdio: 'ignore',
      env: cleanEnv(process.env),
      cwd: path.dirname(door.program),
    });
    child.on('error', () => {
      broken = true;
    });
    child.on('exit', () => {
      gone = Date.now();
    });
    child.unref();
  };
  open();
  let more = MORE_STARTS;
  for (const end = Date.now() + wait; Date.now() < end && !broken;) {
    await pause(250);
    const now = readDoor(folder);
    if (now && !now.on) return SAID.off;
    if (await knock(folder)) return null;
    // One that was still closing sent the new one away: once more, now that it has gone.
    if (gone && Date.now() - gone > 1000 && more > 0) {
      more -= 1;
      open();
    }
  }
  return broken ? SAID.notFound : SAID.notStarted;
}

/** One start for all the calls that wait for it. */
let starting: Promise<string | null> | null = null;

let going = 0;
const queue: (() => void)[] = [];

/** One call. Never tried a second time once it was sent: a change may have been made though no answer came. */
export async function ask(folder: string, request: DoorRequest, wait = START_WAIT): Promise<DoorAnswer> {
  if (going >= AT_ONCE) await new Promise<void>((free) => queue.push(free));
  going += 1;
  try {
    const door = readDoor(folder);
    if (!door) return no(SAID.notFound);
    // Off: Aven is not started for it.
    if (!door.on) return no(SAID.off);
    let aven = await knock(folder);
    if (!aven) {
      starting ??= start(folder, wait).finally(() => {
        starting = null;
      });
      const why = await starting;
      if (why) return no(why);
      aven = await knock(folder);
      if (!aven) return no(SAID.notStarted);
    }
    return await aven(request);
  } finally {
    going -= 1;
    queue.shift()?.();
  }
}
