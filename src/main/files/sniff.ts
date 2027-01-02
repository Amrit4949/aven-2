/* What a file is, by its first bytes: a picture is known by these, never by its name or what a server says. */

export interface ImageFacts {
  mime: string;
  width: number | null;
  height: number | null;
}

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const be16 = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const be32 = (b: Uint8Array, at: number) => be16(b, at) * 65536 + be16(b, at + 2);
const le16 = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, at: number) => le16(b, at) | ((b[at + 2] ?? 0) << 16);

/** The size stands in a frame marker somewhere after the start; the ones before it are passed over. */
function jpegSize(b: Uint8Array): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = b[i + 1] as number;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { height: be16(b, i + 5), width: be16(b, i + 7) };
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    i += marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9) ? 2 : 2 + be16(b, i + 2);
  }
  return null;
}

function svgSize(text: string): ImageFacts | null {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (!tag) return null;
  const length = (name: string) => {
    const v = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i').exec(tag)?.[1];
    return v ? Math.round(Number(v)) : null;
  };
  const box = /\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  return {
    mime: 'image/svg+xml',
    width: length('width') ?? (box ? Math.round(Number(box[1])) : null),
    height: length('height') ?? (box ? Math.round(Number(box[2])) : null),
  };
}

/** The picture these bytes are, or null if they are none that a note can show. */
export function imageOf(b: Uint8Array): ImageFacts | null {
  const sized = (mime: string, width: number | null, height: number | null): ImageFacts => ({ mime, width, height });
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return sized('image/png', be32(b, 16), be32(b, 20));
  if (b.length >= 10 && ascii(b, 0, 4) === 'GIF8') return sized('image/gif', le16(b, 6), le16(b, 8));
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    const size = jpegSize(b);
    return sized('image/jpeg', size?.width ?? null, size?.height ?? null);
  }
  if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') {
    const kind = ascii(b, 12, 16);
    if (kind === 'VP8X') return sized('image/webp', le24(b, 24) + 1, le24(b, 27) + 1);
    if (kind === 'VP8L') {
      const bits = le16(b, 21) | (le16(b, 23) << 16);
      return sized('image/webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    return sized('image/webp', le16(b, 26) & 0x3fff, le16(b, 28) & 0x3fff);
  }
  if (b.length >= 26 && ascii(b, 0, 2) === 'BM' && (b[14] === 40 || b[14] === 108 || b[14] === 124))
    return sized('image/bmp', le24(b, 18), Math.abs(be32(Uint8Array.of(b[25]!, b[24]!, b[23]!, b[22]!), 0) | 0));
  const head = ascii(b, 0, Math.min(b.length, 1024)).replace(/^\u00ef\u00bb\u00bf/, '');
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg\b/i.test(head))
    return svgSize(new TextDecoder().decode(b.subarray(0, 4096)));
  return null;
}

const BY_NAME: Record<string, string> = {
  pdf: 'application/pdf',
  webm: 'audio/webm',
  txt: 'text/plain',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  zip: 'application/zip',
};

/** The kind of a file that may be a video, by its name and first bytes; null for any other. A "webm" may hold sound
    alone: it is a video only where a track of pictures is named in it. */
export function videoMime(name: string, head: Uint8Array): string | null {
  const ext = /\.([^.]*)$/.exec(name)?.[1]?.toLowerCase();
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'mov') return 'video/quicktime';
  if (ext !== 'webm') return null;
  const words = Buffer.from(head.subarray(0, 65536)).toString('latin1');
  return /V_(VP8|VP9|AV1|MPEG)/.test(words) ? 'video/webm' : null;
}

export const mimeByName = (name: string): string =>
  BY_NAME[/\.([^.]*)$/.exec(name)?.[1]?.toLowerCase() ?? ''] ?? 'application/octet-stream';
