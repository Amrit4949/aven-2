/* Made-up files to bring in, written at run time: pictures, a PDF, sound, and a file of exported notes (.enex)
   built from the format as the plan of phase 13 describes it. Nothing here is anyone's. */
import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

/** A small PNG of one colour, `shade` making each one different bytes. */
export function png(width, height, shade = 0) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const line = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) line.set([(200 + shade) % 256, 170, (90 + shade * 7) % 256], 1 + x * 3);
  const pixels = Buffer.concat(Array.from({ length: height }, () => line));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
export const PDF = Buffer.from('%PDF-1.4\n% a made-up paper with nothing in it\n%%EOF\n');

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** One resource of an exported note. `data` null: its base64 is broken. */
export const resource = (bytes, mime, name, data) =>
  `<resource><data encoding="base64">\n${data ?? bytes.toString('base64').replace(/.{76}/g, '$&\n')}\n</data>` +
  `<mime>${mime}</mime><resource-attributes><file-name>${escape(name)}</file-name></resource-attributes></resource>`;

export const noteXml = ({
  title,
  content,
  created = '20261102T093000Z',
  updated = '20261222T181500Z',
  tags = [],
  resources = [],
  url,
}) =>
  // prettier-ignore
  `<note><title>${escape(title)}</title>` +
  `<content><![CDATA[<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE en-note SYSTEM "about:blank">\n<en-note>${content}</en-note>]]></content>` +
  `<created>${created}</created><updated>${updated}</updated>` +
  tags.map((t) => `<tag>${escape(t)}</tag>`).join('') +
  (url ? `<note-attributes><source-url>${escape(url)}</source-url></note-attributes>` : '') +
  resources.join('') +
  '</note>\n';

export const enex = (notes, encoding = 'UTF-8') =>
  `<?xml version="1.0" encoding="${encoding}"?>\n<!DOCTYPE en-export SYSTEM "about:blank">\n` +
  `<en-export export-date="20261226T100000Z">\n${notes.join('')}</en-export>\n`;
