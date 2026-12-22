/* One "notes/<title>--<id>.md" file of the old app's Drive folder: the facts at
   the top, the body, and the blocks the old app added to the Drive copy only. */

export interface OldNoteFile {
  meta: Record<string, unknown>;
  body: string;
  /** Words an AI or the text reader found in a picture, by picture id. */
  pictureTexts: { id: string; text: string }[];
  inkText: string | null;
  sideNotes: { id: string; title: string; x: number; y: number; width: number; body: string }[];
  /** False when the body's length is not what the file says it should be. */
  lengthMatches: boolean | null;
}

const FRONT = /^---\n([\s\S]*?)\n---\n?/;

const attr = (s: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(s)?.[1] ?? '';

export function readNoteFile(text: string): OldNoteFile {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const front = FRONT.exec(src);
  const meta: Record<string, unknown> = {};
  for (const line of (front?.[1] ?? '').split('\n')) {
    const m = /^([A-Za-z][\w-]*):[ \t]*(.*)$/.exec(line);
    if (m) meta[m[1] as string] = readValue(m[2] ?? '');
  }
  let body = front ? src.slice(front[0].length) : src;
  const pictureTexts: OldNoteFile['pictureTexts'] = [];
  const sideNotes: OldNoteFile['sideNotes'] = [];
  let inkText: string | null = null;

  const take = (name: string, use: (tag: string, inner: string) => void) => {
    const re = new RegExp(`\\n*<!-- AVEN_${name}_START([^>]*)-->([\\s\\S]*?)<!-- AVEN_${name}_END[^>]*-->`, 'g');
    body = body.replace(re, (_, tag: string, inner: string) => {
      use(tag, inner);
      return '';
    });
  };
  const unquote = (s: string) =>
    s
      .split('\n')
      .map((l) => l.replace(/^>[ \t]?/, ''))
      .join('\n')
      .trim();
  take('MULTIMODAL_IMAGE', (tag, inner) => pictureTexts.push({ id: attr(tag, 'id'), text: unquote(inner) }));
  take('MULTIMODAL_INK', (_, inner) => {
    inkText = unquote(inner);
  });
  take('CONTAINER', (tag, inner) =>
    sideNotes.push({
      id: attr(tag, 'id'),
      title: attr(tag, 'title'),
      x: Number(attr(tag, 'x')) || 0,
      y: Number(attr(tag, 'y')) || 0,
      width: Number(attr(tag, 'width')) || 0,
      body: inner.replace(/^\n+|\n+$/g, ''),
    }),
  );

  const said = Number(meta.bodyLength);
  const trimmed = body.replace(/\n+$/, '');
  return {
    meta,
    body: trimmed,
    pictureTexts,
    inkText,
    sideNotes,
    lengthMatches: Number.isFinite(said) ? Math.abs(trimmed.length - said) <= 2 : null,
  };
}

function readValue(raw: string): unknown {
  const v = raw.trim();
  if (/^["[{]|^(true|false|null)$|^-?\d+(\.\d+)?$/.test(v)) {
    try {
      return JSON.parse(v);
    } catch {
      /* kept as words */
    }
  }
  return v;
}
