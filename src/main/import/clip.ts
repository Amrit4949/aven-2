/* "Bring in a web page": the page is fetched and shown as it would be kept; nothing is written until "Keep". Then
   its pictures are fetched by the same rules and kept, and it becomes a note of kind "clip" with its address. */

import { randomUUID } from 'node:crypto';
import type { News } from '../../shared/api';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { decodeText } from '../../shared/import/text';
import { titled } from '../../shared/import/title';
import type { WebKept, WebLook, WebPreview, WebTrouble } from '../../shared/import/web';
import type { Files } from '../files/files';
import { imageOf } from '../files/sniff';
import { safeName } from '../files/names';
import type { Library } from '../library/library';
import type { ReadingPage } from './page';
import { get, testOrigin, WebError } from './web';

export interface ClippingOptions {
  library: () => Library;
  files: Files;
  page: () => Promise<ReadingPage>;
  tell: (news: News) => void;
  wrote: () => void;
  env: NodeJS.ProcessEnv;
}

const MOST_PICTURES = 100;
const PICTURE_MOST = 10 * 1024 * 1024;
/** All pictures of one page together. */
const ALL_MOST = 100 * 1024 * 1024;
const LOST = '(a picture that did not come)';

const sources = (blocks: DocNode[], into: Set<string> = new Set()): Set<string> => {
  for (const n of blocks) {
    const src = n.type === 'picture' && !n.attrs?.id ? String(n.attrs?.src ?? '') : '';
    if (/^https?:\/\//i.test(src)) into.add(src);
    if (n.content) sources(n.content, into);
  }
  return into;
};

/** The pictures that came get their file; the address stays with each, as after "Get it". Any other place holds
    words: nothing of the note may ask the web for anything later. */
const placed = (blocks: DocNode[], ids: Map<string, string>): DocNode[] =>
  blocks.map((n): DocNode => {
    if (n.type === 'picture' && !n.attrs?.id) {
      const id = ids.get(String(n.attrs?.src ?? ''));
      return id
        ? { ...n, attrs: { ...n.attrs, id } }
        : { type: 'text', text: LOST, ...(n.marks ? { marks: n.marks } : {}) };
    }
    return n.content ? { ...n, content: placed(n.content, ids) } : n;
  });

export class Clipping {
  private preview: WebPreview | null = null;
  private stopping = new AbortController();

  constructor(private readonly options: ClippingOptions) {}

  async read(address: string): Promise<WebLook> {
    this.stop();
    const { signal } = this.stopping;
    let page: ReadingPage | null = null;
    try {
      const got = await get(String(address).trim(), {
        test: testOrigin(this.options.env),
        accept: 'text/html,application/xhtml+xml',
        signal,
      });
      const [type, ...more] = got.type.toLowerCase().split(';');
      if (type!.trim() && !/^(text\/html|application\/xhtml\+xml|text\/plain)$/.test(type!.trim())) throw new WebError('not-page'); // prettier-ignore
      const said = /charset\s*=\s*"?([\w-]+)/.exec(more.join(';'))?.[1];
      let text: string;
      try {
        text = said ? new TextDecoder(said).decode(got.bytes) : decodeText(got.bytes, true).text;
      } catch {
        text = decodeText(got.bytes, true).text;
      }
      page = await this.options.page();
      const read = await page.web(text, got.url);
      if (signal.aborted) throw new WebError('stopped');
      if (read.letters < 25) throw new WebError('scripts');
      const already = this.options.library().hasSource(got.url);
      const { title, blocks } = titled(read.title, read.blocks);
      this.preview = {
        id: randomUUID(),
        url: got.url,
        title,
        blocks,
        pictures: sources(read.blocks).size,
        already,
        little: read.scripted && read.letters < 400,
      };
      return { ok: true, preview: this.preview };
    } catch (e) {
      if (e instanceof WebError) return { ok: false, why: e.why satisfies WebTrouble };
      throw e;
    } finally {
      page?.close();
    }
  }

  async keep(id: string, into: { id: string } | { name: string }): Promise<WebKept> {
    const preview = this.preview;
    if (!preview || preview.id !== id) return { ok: false, noteId: null, pictures: 0, lost: 0 };
    this.preview = null;
    this.stopping = new AbortController();
    const { signal } = this.stopping;
    const all = [...sources(preview.blocks)];
    const ids = new Map<string, string>();
    let bytes = 0;
    let done = 0;
    for (const src of all.slice(0, MOST_PICTURES)) {
      if (signal.aborted || bytes > ALL_MOST) break;
      this.options.tell({ about: 'web', done, total: all.length });
      try {
        const got = await get(src, { test: testOrigin(this.options.env), accept: 'image/*', signal, most: PICTURE_MOST }); // prettier-ignore
        if (imageOf(got.bytes)) {
          bytes += got.bytes.length;
          const name = safeName(nameOf(got.url), 'picture');
          ids.set(src, (await this.options.files.add(got.bytes, name, src)).id);
        }
      } catch (e) {
        if (!(e instanceof WebError)) throw e;
      }
      done += 1;
    }
    const library = this.options.library();
    let notebookId = 'id' in into ? String(into.id) : '';
    if ('name' in into) {
      const name = String(into.name).trim().slice(0, 200);
      const there = library.notebooks().find((b) => b.name.trim().toLowerCase() === name.toLowerCase());
      notebookId = (there ?? library.saveNotebook({ name })).id;
    }
    const doc: NoteDoc = { type: 'doc', content: placed(preview.blocks, ids) };
    const note = library.createNote({ notebookId, title: preview.title, doc, kind: 'clip', source: preview.url });
    this.options.wrote();
    return { ok: true, noteId: note.id, pictures: ids.size, lost: all.length - ids.size };
  }

  stop(): void {
    this.stopping.abort();
    this.stopping = new AbortController();
  }
}

function nameOf(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
  } catch {
    return '';
  }
}
