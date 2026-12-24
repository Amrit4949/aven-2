/* Linux only. The old sheet is set in Segoe UI and Georgia, which only Windows has. Selawik and Gelasio have
   the same widths. They are fetched at an exact version into a folder outside this project (AVEN_OLD_FONTS,
   see check.yml), and never shipped. Here they are unpacked to where the system looks for letters. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

/** WOFF is the same tables, each packed by itself. */
function unpacked(woff) {
  const n = woff.readUInt16BE(12);
  const head = Buffer.alloc(12 + n * 16);
  woff.copy(head, 0, 4, 8);
  const pow = 2 ** Math.floor(Math.log2(n));
  head.writeUInt16BE(n, 4);
  head.writeUInt16BE(pow * 16, 6);
  head.writeUInt16BE(Math.log2(pow), 8);
  head.writeUInt16BE((n - pow) * 16, 10);
  const out = [head];
  let at = head.length;
  for (let i = 0; i < n; i += 1) {
    const e = 44 + i * 20;
    const [from, packed, size] = [4, 8, 12].map((k) => woff.readUInt32BE(e + k));
    const raw = woff.subarray(from, from + packed);
    const table = packed < size ? inflateSync(raw) : raw;
    woff.copy(head, 12 + i * 16, e, e + 4);
    woff.copy(head, 16 + i * 16, e + 16, e + 20);
    head.writeUInt32BE(at, 20 + i * 16);
    head.writeUInt32BE(size, 24 + i * 16);
    const full = Buffer.alloc(Math.ceil(size / 4) * 4);
    table.copy(full);
    out.push(full);
    at += full.length;
  }
  return Buffer.concat(out);
}

/** Answers with the names of the letters that the old page will really be laid out with. */
export function oldFonts(scratch) {
  if (process.platform === 'win32') return 'Segoe UI and Georgia';
  const from = process.env.AVEN_OLD_FONTS;
  if (!from || !existsSync(from)) return 'whatever this machine has (AVEN_OLD_FONTS is not set)';
  const data = path.join(scratch, 'share');
  const to = path.join(data, 'fonts');
  mkdirSync(to, { recursive: true });
  for (const font of ['selawik', 'gelasio']) {
    const folder = path.join(from, 'node_modules', '@fontsource', font, 'files');
    for (const name of readdirSync(folder).filter((f) => /-latin-\d00-normal\.woff$/.test(f)))
      writeFileSync(path.join(to, name.replace('.woff', '.ttf')), unpacked(readFileSync(path.join(folder, name))));
  }
  process.env.XDG_DATA_HOME = data;
  return 'Selawik and Gelasio, which have the widths of Segoe UI and Georgia';
}
