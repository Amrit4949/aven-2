/* Exported notes (.enex): XML with a `note` for each note. A note has a `title`, its `content` (HTML-like, in
   CDATA), `created` and `updated` as 20261222T093000Z, `tag`s and `resource`s; a resource has its bytes as base64
   in `data`, its kind in `mime` and its name in `resource-attributes`. The file is read a piece at a time, and the
   bytes of a resource are handed on as they come: they are never held here. */

import { MAX_NOTE_TEXT } from './types';
import { XmlStream } from './xml';

export interface EnexNote {
  title: string;
  content: string;
  created: string;
  updated: string;
  tags: string[];
  url: string;
  /** Words of parts of the note that are not known here, a line each: "name: words". */
  more: string[];
  /** The file ended, or went wrong, in the middle of this note. */
  cut: boolean;
  /** Its text is longer than a note can be: it was not kept. */
  tooLarge: boolean;
}

export type EnexEvent =
  | { type: 'data-start' }
  | { type: 'data'; text: string }
  /** The resource whose data came before has ended. `cut`: in the middle of its data. */
  | { type: 'resource'; mime: string; name: string; data: boolean; cut: boolean }
  | { type: 'note'; note: EnexNote };

/** A date of the file, or null where it is none. */
export function enexDate(text: string): number | null {
  const m = /^\s*(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z?\s*$/.exec(text);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  const at = Date.UTC(y, mo - 1, d, h, mi, s);
  const back = new Date(at);
  return y >= 1970 && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d && h < 24 && mi < 60 && s < 61
    ? at
    : null;
}

interface Resource {
  mime: string;
  name: string;
  data: boolean;
}
/** A name or a title longer than this is cut. */
const SHORT = 64 * 1024;
/** The parts of a note that are known. */
const PARTS = new Set(['title', 'content', 'created', 'updated', 'tag', 'resource', 'note-attributes']);

export class EnexReader {
  /** A file of exported notes was seen at all. */
  seen = false;
  private readonly xml: XmlStream;
  private out: EnexEvent[] = [];
  private path: string[] = [];
  private note: EnexNote | null = null;
  private resource: Resource | null = null;
  /** Words of a part that is not known, as they come. */
  private words = '';

  constructor() {
    this.xml = new XmlStream({
      open: (name, attrs) => this.open(name.toLowerCase(), attrs),
      close: (name) => this.close(name.toLowerCase()),
      text: (text) => this.text(text),
    });
  }

  push(piece: string): EnexEvent[] {
    this.xml.push(piece);
    return this.take();
  }

  /** The file has ended. A note that was not closed comes as far as it got, marked as cut. */
  end(): EnexEvent[] {
    this.xml.end();
    this.finish(true);
    return this.take();
  }

  private take(): EnexEvent[] {
    const out = this.out;
    this.out = [];
    return out;
  }

  private open(name: string, attrs: Record<string, string>): void {
    if (name === 'en-export') {
      this.seen = true;
      return;
    }
    if (name === 'note') {
      this.seen = true;
      this.finish(true);
      this.note = {
        title: '',
        content: '',
        created: '',
        updated: '',
        tags: [],
        url: '',
        more: [],
        cut: false,
        tooLarge: false,
      };
      this.path = ['note'];
      return;
    }
    if (!this.note) return;
    this.wordsEnd();
    if (name === 'resource') {
      this.closeResource(true);
      this.resource = { mime: '', name: '', data: false };
    }
    if (name === 'tag') this.note.tags.push('');
    if (name === 'data' && this.resource && (attrs.encoding ?? 'base64').toLowerCase() === 'base64') {
      this.resource.data = true;
      this.out.push({ type: 'data-start' });
    }
    this.path.push(name);
  }

  private close(name: string): void {
    if (!this.note) return;
    if (name === 'note') {
      this.finish(false);
      return;
    }
    this.wordsEnd();
    if (name === 'resource') this.closeResource(false);
    const at = this.path.lastIndexOf(name);
    if (at > 0) this.path.length = at;
  }

  /** Words of a part that is not known are kept with the name they had. */
  private wordsEnd(): void {
    const words = this.words.replace(/\s+/g, ' ').trim();
    this.words = '';
    if (words) this.note?.more.push(`${this.path.at(-1)}: ${words}`);
  }

  private text(text: string): void {
    const note = this.note;
    if (!note) return;
    const here = this.path[this.path.length - 1];
    const parent = this.path[this.path.length - 2];
    const res = this.resource;
    if (here === 'data' && parent === 'resource' && res?.data) {
      this.out.push({ type: 'data', text });
      return;
    }
    if (this.path.length > 1 && !PARTS.has(this.path[1]!)) {
      if (this.words.length < SHORT) this.words += text;
      return;
    }
    const add = (s: string) => (s.length < SHORT ? s + text : s);
    if (here === 'mime' && res) res.mime = add(res.mime);
    else if (here === 'file-name' && res) res.name = add(res.name);
    else if (parent === 'note' && here === 'title') note.title = add(note.title);
    else if (parent === 'note' && here === 'created') note.created = add(note.created);
    else if (parent === 'note' && here === 'updated') note.updated = add(note.updated);
    else if (parent === 'note' && here === 'tag') note.tags[note.tags.length - 1] = add(note.tags.at(-1) ?? '');
    else if (parent === 'note-attributes' && here === 'source-url') note.url = add(note.url);
    else if (parent === 'note' && here === 'content' && !note.tooLarge) {
      if (note.content.length + text.length > MAX_NOTE_TEXT) {
        note.tooLarge = true;
        note.content = '';
      } else note.content += text;
    }
  }

  private closeResource(cut: boolean): void {
    const res = this.resource;
    if (!res) return;
    this.resource = null;
    this.out.push({ type: 'resource', mime: res.mime.trim(), name: res.name.trim(), data: res.data, cut });
  }

  private finish(cut: boolean): void {
    const note = this.note;
    if (!note) return;
    this.wordsEnd();
    this.closeResource(cut);
    this.note = null;
    this.path = [];
    note.cut = cut;
    note.title = note.title.replace(/\s+/g, ' ').trim();
    note.tags = note.tags.map((t) => t.trim()).filter(Boolean);
    note.url = note.url.trim();
    this.out.push({ type: 'note', note });
  }
}
