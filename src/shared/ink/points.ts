/* Pen points, packed the way the old app packed them: running differences, zig-zag,
   variable-length bytes, base64. A stroke of 20 points is about 60 characters. */

export interface Point {
  x: number;
  y: number;
  p: number;
}

function bytesOf(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** `unit` is how many steps one unit was cut into: 10 in old notes, 100 in new ones. */
export function unpackPoints(text: string, unit: number): Point[] {
  const bytes = bytesOf(text);
  const out: Point[] = [];
  const now = [0, 0, 0];
  let axis = 0;
  let value = 0;
  let shift = 1;
  for (const b of bytes) {
    value += (b & 127) * shift;
    shift *= 128;
    if (b & 128) continue;
    now[axis] = (now[axis] as number) + (value % 2 ? -(value + 1) / 2 : value / 2);
    value = 0;
    shift = 1;
    axis += 1;
    if (axis === 3) {
      out.push({
        x: (now[0] as number) / unit,
        y: (now[1] as number) / unit,
        p: Math.min(1, Math.max(0, (now[2] as number) / 100)),
      });
      axis = 0;
    }
  }
  return out;
}

export function packPoints(points: Point[], unit: number): string {
  const bytes: number[] = [];
  const last = [0, 0, 0];
  for (const pt of points) {
    [Math.round(pt.x * unit), Math.round(pt.y * unit), Math.round(pt.p * 100)].forEach((v, i) => {
      const d = v - (last[i] as number);
      last[i] = v;
      let z = d < 0 ? -d * 2 - 1 : d * 2;
      while (z >= 128) {
        bytes.push((z % 128) + 128);
        z = Math.floor(z / 128);
      }
      bytes.push(z);
    });
  }
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
