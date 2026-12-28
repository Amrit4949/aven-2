/* How the two ends of the pipe know each other (phase 13b). Both hold the secret of this opening, and neither ever
   sends it, nor anything else before the other has shown that it knows it:

     app   "aven-door " and 64 signs made up for this call
     Aven  64 signs of its own, a space, and its proof
     app   its proof, and then the request

   A proof is the HMAC of who gives it, the pipe's name, and the signs of both sides. So it holds for this one call
   and this one pipe: a program that has taken a name Aven once had cannot pass it on to the Aven that runs now. */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Socket } from 'node:net';

const SIGNS = '[0-9a-f]{64}';
const HELLO = new RegExp(`^aven-door (${SIGNS})$`);
const SHOWN = new RegExp(`^(${SIGNS}) (${SIGNS})$`);
/** No line is longer until both have shown who they are. */
export const PROOF_MOST = 160;

export const fresh = (): string => randomBytes(32).toString('hex');
export const hello = (app: string): string => `aven-door ${app}`;
export const readHello = (line: string): string | null => HELLO.exec(line)?.[1] ?? null;
export function readShown(line: string): { aven: string; proof: string } | null {
  const m = SHOWN.exec(line);
  return m ? { aven: m[1]!, proof: m[2]! } : null;
}

export const proofOf = (who: 'aven' | 'app', secret: Buffer, pipe: string, app: string, aven: string): string =>
  createHmac('sha256', secret)
    .update([`aven-door 2 ${who}`, pipe, app, aven].join('\0'))
    .digest('hex');

export function sameProof(given: string, wanted: string): boolean {
  const [a, b] = [Buffer.from(given), Buffer.from(wanted)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Hands over each line that comes, without its end. `most`: how long the line that is coming may be; a longer one,
    ended or not, is told once and nothing is read any more. */
export function eachLine(socket: Socket, most: () => number, line: (bytes: Buffer) => void, over: () => void): void {
  let parts: Buffer[] = [];
  let size = 0;
  let shut = false;
  socket.on('data', (data: Buffer) => {
    for (let rest = data; rest.length && !shut && !socket.destroyed;) {
      const end = rest.indexOf(10);
      const piece = end < 0 ? rest : rest.subarray(0, end);
      size += piece.length;
      if (size > most()) {
        shut = true;
        parts = [];
        return over();
      }
      parts.push(piece);
      if (end < 0) return;
      const whole = Buffer.concat(parts);
      parts = [];
      size = 0;
      rest = rest.subarray(end + 1);
      line(whole);
    }
  });
}
