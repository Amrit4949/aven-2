/* Everything the window may ask about files: keeping them, opening and saving copies of them, the clipboard,
   and getting a web picture. The library's own files are never handed out: a program is only ever given a copy,
   under its real name, in the folder "Opened". Large files are read and written in parts, so that the app goes
   on answering meanwhile. */

import { app, clipboard, ClipboardItem, dialog, session, shell, type BrowserWindow } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, open, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  isProgram,
  MAX_FILE,
  sizeName,
  VIDEO_ENDINGS,
  videoName,
  type Taken,
  type TakeResult,
  type WebPicture,
} from '../../shared/files';
import type { Library } from '../library/library';
import type { NewFile } from '../library/notes';
import { safeName, within } from './names';
import { imageOf, mimeByName, videoMime, type ImageFacts } from './sniff';
import { getPicture } from './web';

/** What the start of a file is read to, to know whether it is a picture. */
const HEAD = 512 * 1024;
const PICTURES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'];

export class Files {
  private readonly opened: string;
  /** Files on their way into the library. The power may go while one is written. */
  private readonly parts: string;
  private readonly started = Date.now();
  private web: Electron.Session | null = null;

  constructor(
    private readonly userData: string,
    private readonly library: () => Library,
    private readonly win: () => BrowserWindow | null,
    /** Told of each picture that came in, so that its words are read soon. */
    private readonly picture: (id: string) => void = () => undefined,
  ) {
    this.opened = path.join(userData, 'Opened');
    this.parts = path.join(userData, 'Library', 'files', 'parts');
  }

  /** At each start: what is left of files that were cut off half-way goes. No note knows of them, and they
      would keep up to 200 MB each. Only what Aven names so itself, and nothing written since this start. */
  async clearParts(): Promise<void> {
    for (const name of await readdir(this.parts).catch(() => [])) {
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.part$/.test(name)) continue;
      const part = path.join(this.parts, name);
      const facts = await stat(part).catch(() => null);
      if (facts?.isFile() && facts.mtimeMs < this.started) await rm(part, { force: true }).catch(() => undefined);
    }
  }

  /** A new name among the parts, which are cleared at each start. */
  async newPart(): Promise<string> {
    await mkdir(this.parts, { recursive: true });
    return path.join(this.parts, `${randomUUID()}.part`);
  }

  // ---- keeping -------------------------------------------------------------------------------

  private record(info: NewFile, id: string, size: number, brought = false): Taken {
    const library = this.library();
    const row = brought ? library.keepBrought(id, size, info) : library.keepFile(id, size, info);
    if (row.mime.startsWith('image/') && info.kind === 'picture') this.picture(row.id);
    return {
      id: row.id,
      name: info.name ?? row.name,
      size: row.size,
      picture: row.mime.startsWith('image/'),
      width: row.width,
      height: row.height,
      ...(info.kind === 'document' && videoName(info.name ?? '') ? { video: true } : {}),
    };
  }

  private infoOf(name: string, head: Uint8Array, picture: ImageFacts | null, asFile = false): NewFile {
    const image = asFile ? null : picture;
    return {
      kind: image ? 'picture' : 'document',
      name,
      mime: image?.mime ?? picture?.mime ?? videoMime(name, head) ?? mimeByName(name),
      ...(picture?.width ? { width: picture.width } : {}),
      ...(picture?.height ? { height: picture.height } : {}),
    };
  }

  /** A part that was written whole and hashed (`id`) takes its place in the library. */
  async adopt(part: string, id: string, size: number, info: NewFile): Promise<Taken> {
    const target = this.target(id, info.mime);
    const there = await stat(target).catch(() => null);
    if (there?.size !== size) {
      await mkdir(path.dirname(target), { recursive: true });
      await rename(part, target);
    } else await rm(part, { force: true });
    return this.record(info, id, size, true);
  }

  /** Where the file with these bytes lies, or is to be written. */
  private target(id: string, mime: string): string {
    return this.library().fileOf(id)?.path ?? this.library().filePath(id, mime);
  }

  /** Bytes the window has: a screenshot, or a picture inside pasted text. */
  async add(bytes: Uint8Array, name: string, from?: string): Promise<Taken> {
    if (bytes.length > MAX_FILE) throw new Error('[other] too large');
    const picture = imageOf(bytes);
    const info = { ...this.infoOf(name, bytes, picture), ...(from ? { data: { from } } : {}) };
    const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
    const target = this.target(id, info.mime);
    const there = await stat(target).catch(() => null);
    // One of another size is a file that was cut off: it is put right.
    if (there?.size !== bytes.length) {
      const part = await this.newPart();
      await mkdir(path.dirname(target), { recursive: true });
      try {
        const handle = await open(part, 'w');
        try {
          await handle.writeFile(bytes);
          await handle.sync();
        } finally {
          await handle.close();
        }
        await rename(part, target);
      } catch (e) {
        await rm(part, { force: true }).catch(() => undefined);
        throw e;
      }
    }
    return this.record(info, id, bytes.length);
  }

  /** One file of the computer, copied into the library in parts. */
  /** A number: the file is too large, and this many bytes. */
  private async takeOne(from: string, asFile: boolean, brought: boolean): Promise<Taken | number> {
    const facts = await stat(from);
    if (!facts.isFile()) throw new Error('Not a file');
    if (facts.size > MAX_FILE) return facts.size;
    const name = path.basename(from);
    const part = await this.newPart();
    try {
      const hash = createHash('sha256');
      let size = 0;
      const heads: Buffer[] = [];
      const handle = await open(part, 'w');
      try {
        for await (const chunk of createReadStream(from)) {
          const bytes = chunk as Buffer;
          hash.update(bytes);
          if (size < HEAD) heads.push(bytes);
          size += bytes.length;
          if (size > MAX_FILE) return size;
          await handle.writeFile(bytes);
        }
        await handle.sync();
      } finally {
        await handle.close();
      }
      const head = Buffer.concat(heads);
      const info = this.infoOf(name, head, imageOf(head), asFile);
      const id = hash.digest('hex').slice(0, 32);
      const target = this.target(id, info.mime);
      const there = await stat(target).catch(() => null);
      if (there?.size !== size) {
        await mkdir(path.dirname(target), { recursive: true });
        await rename(part, target);
      }
      return this.record(info, id, size, brought);
    } finally {
      // Only the part that was not moved to its place: never a file of the library.
      await rm(part, { force: true }).catch(() => undefined);
    }
  }

  /** Files of the computer. A picture is kept as a picture, unless `asFile` says they are all files. `brought`: they
      come with files being brought in, whose end waits for the disk. */
  async take(paths: string[], asFile = false, brought = false): Promise<TakeResult> {
    const out: TakeResult = { files: [], tooLarge: [], failed: [] };
    for (const from of paths) {
      try {
        const taken = await this.takeOne(from, asFile, brought);
        if (typeof taken === 'number') out.tooLarge.push(`${path.basename(from)} (${sizeName(taken)})`);
        else out.files.push(taken);
      } catch {
        out.failed.push(path.basename(from));
      }
    }
    return out;
  }

  async pick(kind: 'picture' | 'file' | 'video'): Promise<TakeResult> {
    const only = {
      picture: { title: 'Choose pictures', filters: [{ name: 'Pictures', extensions: PICTURES }] },
      video: { title: 'Choose videos', filters: [{ name: 'Videos', extensions: VIDEO_ENDINGS }] },
      file: { title: 'Choose files' },
    }[kind];
    const ask = { ...only, properties: ['openFile' as const, 'multiSelections' as const] };
    const win = this.win();
    const { canceled, filePaths } = await (win ? dialog.showOpenDialog(win, ask) : dialog.showOpenDialog(ask));
    return canceled ? { files: [], tooLarge: [], failed: [] } : this.take(filePaths, kind === 'file');
  }

  // ---- giving out ----------------------------------------------------------------------------

  private stored(id: string): string {
    const file = this.library().fileOf(id);
    if (!file) throw new Error('[missing] no file');
    return file.path;
  }

  private async same(file: string, id: string): Promise<boolean> {
    try {
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
      return hash.digest('hex').slice(0, 32) === id;
    } catch {
      return false;
    }
  }

  private async madeList(): Promise<{ at: string; id: string }[]> {
    try {
      const list = JSON.parse(await readFile(path.join(this.opened, 'made.json'), 'utf8')) as unknown;
      return Array.isArray(list) ? (list as { at: string; id: string }[]) : [];
    } catch {
      return [];
    }
  }

  /** A copy under its real name, opened by the computer's own program. A copy that was changed there is kept:
      the next one goes into a folder beside it. */
  async open(id: string, name: string): Promise<void> {
    const real = safeName(name);
    if (isProgram(real)) throw new Error('[other] a program is only saved');
    const from = this.stored(id);
    let target = '';
    let at = '';
    for (let n = 0; ; n += 1) {
      at = path.join(n ? `${id.slice(0, 8)}-${n}` : id.slice(0, 8), real);
      target = path.join(this.opened, at);
      if (!(await stat(target).catch(() => null))) {
        await mkdir(path.dirname(target), { recursive: true });
        await copyFile(from, target);
        const list = await this.madeList();
        list.push({ at, id });
        await writeFile(path.join(this.opened, 'made.json'), JSON.stringify(list));
        break;
      }
      if (await this.same(target, id)) break;
    }
    const wrong = await shell.openPath(target);
    if (wrong) throw new Error(wrong);
  }

  /** At each start: the copies Aven made go, but not one that was changed since, which holds someone's work,
      and nothing another program put there. */
  async emptyOpened(): Promise<void> {
    const list = await this.madeList();
    if (!list.length) return;
    const kept: { at: string; id: string }[] = [];
    for (const made of list) {
      const file = path.join(this.opened, made.at);
      if (!file.startsWith(this.opened + path.sep) || !(await stat(file).catch(() => null))) continue;
      if (!(await this.same(file, made.id))) {
        kept.push(made);
        continue;
      }
      await rm(file, { force: true }).catch(() => kept.push(made));
      // Only if it is empty now.
      await rmdir(path.dirname(file)).catch(() => undefined);
    }
    await writeFile(path.join(this.opened, 'made.json'), JSON.stringify(kept)).catch(() => undefined);
  }

  async save(id: string, name: string): Promise<boolean> {
    const from = this.stored(id);
    const filePath = await this.whereTo(name);
    if (!filePath) return false;
    await copyFile(from, filePath);
    return true;
  }

  async export(bytes: Uint8Array, name: string): Promise<boolean> {
    if (!(bytes instanceof Uint8Array) || bytes.length > MAX_FILE) throw new Error('[other] too large');
    const filePath = await this.whereTo(name);
    if (!filePath) return false;
    await writeFile(filePath, bytes);
    return true;
  }

  private async whereTo(name: string): Promise<string | null> {
    const win = this.win();
    const ask = { defaultPath: path.join(app.getPath('downloads'), safeName(name)) };
    const { canceled, filePath } = await (win ? dialog.showSaveDialog(win, ask) : dialog.showSaveDialog(ask));
    if (canceled || !filePath) return null;
    // Never over a file of the library.
    if (within(filePath, path.join(this.userData, 'Library'))) throw new Error('[other] not into the library');
    return filePath;
  }

  async copyPicture(png: Uint8Array, html: string): Promise<void> {
    await clipboard.write([
      new ClipboardItem({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }), 'text/html': html }),
    ]);
  }

  paste(): void {
    this.win()?.webContents.paste();
  }

  // ---- the web -------------------------------------------------------------------------------

  /** A session of its own, without cookies or a cache, that says nothing about Aven or the computer. */
  private fetcher() {
    if (!this.web) {
      this.web = session.fromPartition('aven-web', { cache: false });
      this.web.setUserAgent(app.userAgentFallback.replace(/ (aven-library|Aven|Electron)[^ ]*\/\S+/gi, ''));
    }
    const ses = this.web;
    return (url: string, init: { signal: AbortSignal }) =>
      ses.fetch(url, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer', headers: { accept: 'image/*' } });
  }

  async webPicture(url: string, atLeast: number): Promise<WebPicture> {
    const got = await getPicture(url, this.fetcher());
    if (!got.ok) return got;
    const { width, height } = got.facts;
    if (atLeast > 0 && ((width !== null && width < atLeast) || (height !== null && height < atLeast)))
      return { ok: false, why: 'small' };
    const name = safeName(decodeURIPart(url), 'picture');
    const kept = await this.add(got.bytes, name, url);
    return { ok: true, id: kept.id, width: kept.width, height: kept.height };
  }
}

/** "chart.png" of an address, or nothing. */
function decodeURIPart(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
  } catch {
    return '';
  }
}
