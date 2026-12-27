/* The bytes of a text file as words. UTF-16 is known by its mark; else UTF-8; else, where the bytes are no
   UTF-8, Windows-1252, the letters of an older Windows. A file that says its letters in a web page is believed. */

export interface Decoded {
  text: string;
  /** The bytes are no text at all. */
  binary: boolean;
}

const decode = (label: string, bytes: Uint8Array, fatal = false): string =>
  new TextDecoder(label, { fatal }).decode(bytes);

/** The letters a web page says it is written in, from its first bytes. */
function saidIn(bytes: Uint8Array): string | null {
  const head = decode('windows-1252', bytes.subarray(0, 4096));
  const said = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1]?.toLowerCase();
  if (!said) return null;
  try {
    return new TextDecoder(said).encoding;
  } catch {
    return null;
  }
}

export function decodeText(bytes: Uint8Array, html = false): Decoded {
  const [a, b, c] = bytes;
  if (a === 0xff && b === 0xfe) return { text: decode('utf-16le', bytes), binary: false };
  if (a === 0xfe && b === 0xff) return { text: decode('utf-16be', bytes), binary: false };
  const bom = a === 0xef && b === 0xbb && c === 0xbf;
  const said = !bom && html ? saidIn(bytes) : null;
  let text: string;
  if (said && said !== 'utf-8' && !said.startsWith('utf-16')) text = decode(said, bytes);
  else
    try {
      text = decode('utf-8', bytes, true);
    } catch {
      // A file that is UTF-8 but for a few broken bytes is read as UTF-8, or every Hindi letter would be lost.
      const loose = decode('utf-8', bytes);
      const broken = loose.split('�').length - 1;
      const whole = [...loose].filter((ch) => ch > '\u007f' && ch !== '�').length;
      text = whole > broken * 4 ? loose : decode('windows-1252', bytes);
    }
  return { text, binary: text.includes('\u0000') };
}
