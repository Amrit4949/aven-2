/* A long recording made out of a short one, the way the recorder writes it. A file of MediaRecorder is a head, and
   then clusters of small packets of sound, each with its time. The long one has the same head and the same packets,
   again and again, each at its later time, in clusters of its own: only the times are written anew. */

const CLUSTER = 0x1f43b675;
const TIMECODE = 0xe7;
const BLOCK = 0xa3;

/** A number as EBML writes it: how long it is stands in its first bits. */
function vint(bytes, at, keepMarker = false) {
  const first = bytes[at];
  let length = 1;
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length += 1;
  let value = keepMarker ? first : first & (0xff >> length);
  let unknown = !keepMarker && value === 0xff >> length;
  for (let i = 1; i < length; i += 1) {
    value = value * 256 + bytes[at + i];
    unknown &&= bytes[at + i] === 0xff;
  }
  return { value, length, unknown };
}

function element(bytes, at) {
  const id = vint(bytes, at, true);
  const size = vint(bytes, at + id.length);
  const from = at + id.length + size.length;
  return { id: id.value, from, size: size.unknown ? null : size.value };
}

/** The head, and every packet with its time in ms. */
export function packetsOf(file) {
  let first = 0;
  while (first + 4 < file.length && file.readUInt32BE(first) !== CLUSTER) first += 1;
  const head = file.subarray(0, first);
  const packets = [];
  let base = 0;
  for (let at = first; at < file.length;) {
    const e = element(file, at);
    if (e.id === CLUSTER) {
      at = e.from;
      continue;
    }
    if (e.size === null || e.from + e.size > file.length) break;
    const body = file.subarray(e.from, e.from + e.size);
    if (e.id === TIMECODE) base = body.readUIntBE(0, body.length);
    else if (e.id === BLOCK) {
      // Track, two bytes of time after the cluster's, one of flags, the sound.
      const track = vint(body, 0).length;
      packets.push({ at: base + body.readInt16BE(track), body: Buffer.from(body), track });
    } else throw new Error(`an element the test does not know: ${e.id.toString(16)}`);
    at = e.from + e.size;
  }
  return { head, packets };
}

const sized = (id, body) => {
  const size = Buffer.alloc(8);
  size.writeBigUInt64BE(BigInt(body.length) | (1n << 56n));
  return Buffer.concat([Buffer.from(id), size, body]);
};

/** `seconds` of sound in pieces of one second each, as the recorder gives them; the first holds the head. */
export function piecesOf(short, seconds) {
  const { head, packets } = packetsOf(short);
  const span = packets.at(-1).at - packets[0].at;
  const each = span / (packets.length - 1);
  const period = Math.round(span + each);
  const pieces = [];
  let second = [];
  let cluster = null;
  for (let turn = 0; ; turn += 1) {
    for (const packet of packets) {
      const at = turn * period + packet.at - packets[0].at;
      const over = at >= seconds * 1000;
      while (second.length && (over || at >= (pieces.length + 1) * 1000)) {
        pieces.push(Buffer.concat(second));
        second = [];
      }
      if (over) {
        pieces[0] = Buffer.concat([head, pieces[0]]);
        return pieces;
      }
      if (cluster === null || at - cluster >= 10_000) {
        cluster = at;
        const time = Buffer.alloc(4);
        time.writeUInt32BE(at);
        second.push(Buffer.from([0x1f, 0x43, 0xb6, 0x75, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), sized([TIMECODE], time)); // prettier-ignore
      }
      const body = Buffer.from(packet.body);
      body.writeInt16BE(at - cluster, packet.track);
      second.push(sized([BLOCK], body));
    }
  }
}
