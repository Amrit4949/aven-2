/* XML read as it comes, a piece at a time, so that a file of a gigabyte never lies in memory whole. It reads what
   a file of exported notes holds: tags and their attributes, words, CDATA. Declarations and comments are passed
   over. What is broken is taken as words, never as a reason to stop. */

export interface XmlSink {
  open: (name: string, attrs: Record<string, string>) => void;
  close: (name: string) => void;
  /** Words between tags. A long run of them comes in several pieces. */
  text: (text: string) => void;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const entities = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
    return NAMED[name] ?? all;
  });

/** A tag, a comment or a declaration longer than this is no tag: its signs are words. */
const LONGEST = 64 * 1024;
const NAME = /^[A-Za-z_:][\w.:-]*/;
const ATTR = /\s+([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;

type State = 'words' | 'cdata' | 'comment';

export class XmlStream {
  private buf = '';
  private state: State = 'words';
  /** A tag has come: a declaration with brackets only stands before the first one. */
  private begun = false;

  constructor(private readonly sink: XmlSink) {}

  push(piece: string): void {
    this.buf += piece;
    this.read(false);
  }

  /** The file has ended. What is left is read as far as it can be. */
  end(): void {
    this.read(true);
    if (this.buf) this.words(this.buf);
    this.buf = '';
  }

  private words(s: string): void {
    if (s) this.sink.text(this.state === 'cdata' ? s : entities(s));
  }

  private read(last: boolean): void {
    let at = 0;
    const s = this.buf;
    for (;;) {
      if (this.state !== 'words') {
        const mark = this.state === 'cdata' ? ']]>' : '-->';
        const end = s.indexOf(mark, at);
        // The last two signs may be the beginning of the end.
        const to = end >= 0 ? end : last ? s.length : Math.max(at, s.length - 2);
        if (this.state === 'cdata') this.words(s.slice(at, to));
        at = to;
        if (end < 0) break;
        at = end + 3;
        this.state = 'words';
        continue;
      }
      const lt = s.indexOf('<', at);
      if (lt < 0) {
        // An "&" near the end may be the beginning of a sign written out.
        const amp = last ? -1 : s.indexOf('&', Math.max(at, s.length - 12));
        const to = amp >= 0 && !s.includes(';', amp) ? amp : s.length;
        this.words(s.slice(at, to));
        at = to;
        break;
      }
      this.words(s.slice(at, lt));
      at = lt;
      const next = this.markup(s, at, last);
      if (next === null) break;
      at = next;
    }
    this.buf = s.slice(at);
  }

  /** Reads what begins with the "<" at `at`, and answers where it ends; null while more is needed. */
  private markup(s: string, at: number, last: boolean): number | null {
    const rest = s.length - at;
    if (rest < 9 && !last && ('<![CDATA['.startsWith(s.slice(at)) || '<!--'.startsWith(s.slice(at)))) return null;
    if (s.startsWith('<![CDATA[', at)) {
      this.state = 'cdata';
      return at + 9;
    }
    if (s.startsWith('<!--', at)) {
      this.state = 'comment';
      return at + 4;
    }
    const after = s[at + 1] ?? '';
    if (!after && !last) return null;
    if (!/[A-Za-z_:/!?]/.test(after)) {
      this.words('<');
      return at + 1;
    }
    // The end of the tag: the first ">" outside quotes (and, for a declaration, outside brackets). Another "<" before
    // it means that this one is broken. So each sign is looked at once, however damaged the file is: this runs in the
    // main process.
    const brackets = after === '!' && !this.begun;
    let broken = false;
    let quote = '';
    let deep = 0;
    let end = -1;
    for (let i = at + 1; i < s.length && i - at <= LONGEST; i += 1) {
      const c = s[i]!;
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (brackets && c === '[') deep += 1;
      else if (brackets && c === ']') deep -= 1;
      else if (c === '<' && deep <= 0) {
        broken = true;
        break;
      } else if (c === '>' && deep <= 0) {
        end = i;
        break;
      }
    }
    if (end < 0) {
      if (!last && !broken && rest <= LONGEST) return null;
      this.begun = true;
      this.words('<');
      return at + 1;
    }
    if (after !== '?') this.begun = true;
    this.tag(s.slice(at + 1, end));
    return end + 1;
  }

  private tag(inside: string): void {
    if (inside[0] === '!' || inside[0] === '?') return;
    if (inside[0] === '/') {
      const name = NAME.exec(inside.slice(1))?.[0];
      if (name) this.sink.close(name);
      return;
    }
    const name = NAME.exec(inside)?.[0];
    if (!name) return;
    const attrs: Record<string, string> = {};
    ATTR.lastIndex = name.length;
    for (let m = ATTR.exec(inside); m; m = ATTR.exec(inside)) attrs[m[1]!] = entities(m[2] ?? m[3] ?? m[4] ?? '');
    this.sink.open(name, attrs);
    if (inside.endsWith('/')) this.sink.close(name);
  }
}
