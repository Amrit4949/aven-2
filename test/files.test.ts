/* What is done with pictures and files in the main process: known by their bytes, got from a web address with
   a limit of size and time, written under safe names, and put into notes. */

import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { safeName, within } from '../src/main/files/names';
import { imageOf, mimeByName } from '../src/main/files/sniff';
import { getPicture } from '../src/main/files/web';
import { Library } from '../src/main/library/library';
import { isProgram, nameToSave, sizeName } from '../src/shared/files';
import type { DocNode } from '../src/shared/doc/types';
import { gif, jpeg, pngOf } from './fixtures/pictures';

describe('a picture is known by its bytes', () => {
  it('its kind and size', () => {
    expect(imageOf(pngOf(40, 20))).toEqual({ mime: 'image/png', width: 40, height: 20 });
    expect(imageOf(gif(1, 1))).toEqual({ mime: 'image/gif', width: 1, height: 1 });
    expect(imageOf(jpeg(300, 200))).toEqual({ mime: 'image/jpeg', width: 300, height: 200 });
    const svg = new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="x" viewBox="0 0 24 16"></svg>');
    expect(imageOf(svg)).toEqual({ mime: 'image/svg+xml', width: 24, height: 16 });
    expect(imageOf(new TextEncoder().encode('<html><body><svg></svg></body></html>'))).toBe(null);
    expect(imageOf(new TextEncoder().encode('Not found'))).toBe(null);
    expect(imageOf(new Uint8Array())).toBe(null);
    expect(mimeByName('Notes.PDF')).toBe('application/pdf');
    expect(mimeByName('thing')).toBe('application/octet-stream');
  });
});

describe('a name and a program', () => {
  it('a name from a note cannot leave the folder or hide what it is', () => {
    expect(safeName('../../etc/passwd')).toBe('.. .. etc passwd'.replace(/^[. ]+/, ''));
    expect(safeName('a\\b/c:d*e?.pdf')).toBe('a b c d e .pdf');
    expect(safeName('  .  ')).toBe('file');
    expect(safeName('CON.txt')).toBe('_CON.txt');
    expect(safeName('gpj.\u202eexe')).toBe('gpj.exe');
    expect(safeName(`${'क'.repeat(200)}.pdf`)).toBe(`${'क'.repeat(60)}.pdf`);
    expect(safeName('report.pdf. . ')).toBe('report.pdf');
  });
  it('knows what lies in the library, on Windows in small letters too', () => {
    const library = path.join(tmpdir(), 'Aven 2', 'Library');
    expect(within(path.join(library, 'files', 'a.png'), library)).toBe(true);
    expect(within(path.join(library, '..', 'Library copy', 'a.png'), library)).toBe(false);
    expect(within(path.join(library, 'x').toLowerCase(), library, true)).toBe(true);
    expect(within(path.join(library, 'x').toLowerCase(), library, false)).toBe(library.toLowerCase() === library);
  });
  it('knows a program, also with dots and spaces after its ending', () => {
    for (const name of ['a.exe', 'a.EXE', 'a.bat', 'a.ps1', 'a.lnk', 'a.hta', 'a.exe.', 'a.cmd ', 'a.tar.js'])
      expect(isProgram(name), name).toBe(true);
    for (const name of ['a.pdf', 'exe', 'a.docx', 'setup', 'a.exe.txt']) expect(isProgram(name), name).toBe(false);
    expect(sizeName(900)).toBe('900 B');
    expect(sizeName(245_760)).toBe('240 KB');
    expect(sizeName(3_565_158)).toBe('3.4 MB');
  });
});

describe('getting a web picture', () => {
  let server: Server;
  let base = '';
  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = req.url ?? '';
      if (url === '/ok.png') return void res.end(pngOf(64, 64));
      if (url === '/moved') return void res.writeHead(302, { location: '/ok.png' }).end();
      if (url === '/gone') return void res.writeHead(404).end('no');
      if (url === '/no') return void res.writeHead(403).end('no');
      if (url === '/text') return void res.end('<html>a page</html>');
      if (url === '/said-large') return void res.writeHead(200, { 'content-length': String(21 * 1024 * 1024) }).end();
      if (url === '/large') {
        // Says nothing of its size, and never stops.
        const chunk = Buffer.alloc(1024 * 1024, 1);
        let sent = 0;
        const more = () => {
          while (sent < 30) {
            sent += 1;
            if (!res.write(chunk)) return void res.once('drain', more);
          }
          res.end();
        };
        return void more();
      }
      // /slow: the head comes, the rest never does.
      res.writeHead(200);
      res.write(pngOf(8, 8).slice(0, 8));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  const get = (at: string, time = 2000) => getPicture(`${base}${at}`, fetch, time);

  it('gets a picture, also one that has moved', async () => {
    const ok = await get('/ok.png');
    expect(ok.ok && ok.facts).toEqual({ mime: 'image/png', width: 64, height: 64 });
    expect((await get('/moved')).ok).toBe(true);
  });
  it('says why one did not come', async () => {
    expect(await get('/gone')).toEqual({ ok: false, why: 'gone' });
    expect(await get('/no')).toEqual({ ok: false, why: 'refused' });
    expect(await get('/text')).toEqual({ ok: false, why: 'not-picture' });
    expect(await get('/said-large')).toEqual({ ok: false, why: 'large' });
    expect(await get('/large')).toEqual({ ok: false, why: 'large' });
    expect(await get('/slow', 300)).toEqual({ ok: false, why: 'slow' });
    expect(await getPicture('file:///etc/passwd', fetch)).toEqual({ ok: false, why: 'address' });
    expect(await getPicture('not an address', fetch)).toEqual({ ok: false, why: 'address' });
    expect(await getPicture('http://127.0.0.1:1/x.png', fetch)).toEqual({ ok: false, why: 'unreachable' });
  });
});

describe('pictures and files into notes', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'aven-files-'));
  const library = new Library(folder);
  afterAll(() => {
    library.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const web = (src: string): DocNode => ({ type: 'picture', attrs: { id: null, src, caption: '' } });
  const para = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });

  it('a row for a file written beside the database, kept once', () => {
    const id = 'a'.repeat(32);
    expect(library.keepFile(id, 3, { kind: 'document', name: 'one.pdf', mime: 'application/pdf' }).name).toBe(
      'one.pdf',
    );
    library.keepFile(id, 3, { kind: 'document', name: 'two.pdf', mime: 'application/pdf' });
    expect(library.filesInfo([id, 'b'.repeat(32)])).toEqual([
      { id, name: 'one.pdf', mime: 'application/pdf', size: 3 },
    ]);
  });

  it('puts got pictures into their places, keeps the address, and makes a version of nothing else', () => {
    const note = library.createNote({
      doc: {
        type: 'doc',
        content: [para(web('http://a.test/1.png'), web('http://a.test/2.png'), web('http://a.test/1.png'))],
      },
    });
    const other = library.createNote({ doc: { type: 'doc', content: [para(web('http://a.test/1.png'))] } });
    const id = 'c'.repeat(32);
    expect(library.putPictures(note.id, [{ src: 'http://a.test/1.png', id }])).toBe(2);
    const now = library.readNote(note.id);
    const pictures = now.doc.content[0]!.content!;
    expect(pictures.map((p) => [p.attrs!.id, p.attrs!.src])).toEqual([
      [id, 'http://a.test/1.png'],
      [null, 'http://a.test/2.png'],
      [id, 'http://a.test/1.png'],
    ]);
    expect(now.rev).toBe(note.rev + 1);
    expect(library.readNote(other.id)).toEqual(other);
    // Nothing to put: nothing changes.
    expect(library.putPictures(note.id, [{ src: 'http://a.test/9.png', id }])).toBe(0);
    expect(library.readNote(note.id).rev).toBe(now.rev);
    // A note in the trash is left as it is.
    library.trash([other.id]);
    expect(library.putPictures(other.id, [{ src: 'http://a.test/1.png', id }])).toBe(0);
  });

  it('puts blocks at the end of a note that was left, and makes a new one that was never written', () => {
    const note = library.createNote({
      doc: { type: 'doc', content: [para({ type: 'text', text: 'here' }), { type: 'paragraph' }] },
    });
    library.appendBlocks(note.id, 'inbox', [para({ type: 'text', text: 'later' })]);
    const doc = library.readNote(note.id).doc.content;
    expect(doc.map((b) => b.content?.[0]?.text)).toEqual(['here', 'later']);
    const id = '00000000-0000-4000-8000-000000000777';
    library.appendBlocks(id, 'inbox', [para({ type: 'text', text: 'new' })]);
    expect(library.readNote(id).doc.content[0]!.content![0]!.text).toBe('new');
  });
});

describe('the name a file is saved under', () => {
  it('has an ending, also that of a recording named with its time', () => {
    expect(nameToSave('Recording, 22 Dec, 14:05', 'audio/webm')).toBe('Recording, 22 Dec, 14.05.webm');
    expect(nameToSave('Class 3.12', 'audio/mp4')).toBe('Class 3.12.m4a');
    expect(nameToSave('Class.MP3', 'audio/mpeg')).toBe('Class.MP3');
    expect(nameToSave('Map', 'image/png')).toBe('Map.png');
    expect(nameToSave('notes.pdf', 'application/pdf')).toBe('notes.pdf');
    expect(safeName(nameToSave('कक्षा 9:30', 'audio/webm'))).toBe('कक्षा 9.30.webm');
  });
});
