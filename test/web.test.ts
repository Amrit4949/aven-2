/* The rules of getting a web page, without the app: which addresses are never asked, what a name may point to, and
   that a test's own server counts only with `AVEN_PROFILE`. Every server here is on this computer; nothing leaves
   it. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { get, isPublic, testOrigin, webAddress, type Resolve } from '../src/main/import/web';

let server: Server;
let origin: string;
let port: number;
const asked: { url: string; headers: Record<string, unknown> }[] = [];

beforeAll(async () => {
  server = createServer((q, a) => {
    asked.push({ url: q.url!, headers: q.headers });
    if (q.url === '/page') {
      a.setHeader('content-type', 'text/html');
      a.setHeader('set-cookie', 'id=1');
      a.end('<p>a page</p>');
    } else if (q.url === '/away') {
      a.writeHead(302, { location: `http://127.0.0.2:${port}/secret` }).end();
    } else if (q.url === '/name') {
      a.writeHead(302, { location: `http://localhost:${port}/secret` }).end();
    } else if (q.url === '/round') {
      a.writeHead(302, { location: '/round' }).end();
    } else if (q.url === '/big') {
      a.end(Buffer.alloc(3000, 'x'));
    } else if (q.url === '/bomb') {
      a.writeHead(200, { 'content-encoding': 'gzip' }).end(zlib.gzipSync(Buffer.alloc(100_000, 'x')));
    } else if (q.url === '/slow') {
      a.writeHead(200).write('a');
    } else a.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = (server.address() as AddressInfo).port;
  origin = `http://127.0.0.1:${port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const why = (work: Promise<unknown>) => work.then(() => 'got', (e: { why?: string }) => e.why ?? 'other'); // prettier-ignore

describe('addresses', () => {
  test('only the public web', () => {
    for (const out of [
      '127.0.0.1',
      '127.255.0.1',
      '0.0.0.0',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.1.1',
      '100.64.0.1',
      '224.0.0.1',
      '255.255.255.255',
      '::1',
      '::',
      'fe80::1',
      'fc00::1',
      'fd12::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:192.168.0.1',
      '::ffff:7f00:1',
      '2002:7f00:1::',
      '64:ff9b::7f00:1',
      'fe80::1%eth0',
    ])
      // prettier-ignore
      expect([out, isPublic(out)]).toEqual([out, false]);
    for (const out of ['8.8.8.8', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8'])
      expect([out, isPublic(out)]).toEqual([out, true]);
  });
  test('what is typed', () => {
    for (const [text, said] of [
      ['ftp://example.org/', 'address'],
      ['file:///etc/passwd', 'address'],
      ['not an address', 'address'],
      ['http://user:secret@example.org/', 'address'],
      ['http://localhost/', 'private'],
      ['http://printer.local/', 'private'],
      ['http://127.0.0.1/', 'private'],
      ['http://2130706433/', 'private'],
      ['http://0x7f.1/', 'private'],
      ['http://[::1]/', 'private'],
      ['http://[::ffff:10.0.0.1]/', 'private'],
      ['http://192.168.0.1:8080/', 'private'],
    ]) {
      let got = 'allowed';
      try {
        webAddress(text!, null);
      } catch (e) {
        got = (e as { why: string }).why;
      }
      expect([text, got]).toEqual([text, said]);
    }
    expect(webAddress('https://example.org/a', null).hostname).toBe('example.org');
  });
  test("a test's server counts only with a test's profile", () => {
    expect(testOrigin({ AVEN_WEB_URL: origin })).toBeNull();
    expect(testOrigin({ AVEN_PROFILE: '', AVEN_WEB_URL: origin })).toBeNull();
    expect(testOrigin({ AVEN_PROFILE: '/tmp/x', AVEN_WEB_URL: origin })).toBe(origin);
    expect(testOrigin({ AVEN_PROFILE: '/tmp/x' })).toBeNull();
  });
});

describe('getting a page', () => {
  test('without the test’s leave this computer is never asked', async () => {
    const before = asked.length;
    expect(await why(get(`${origin}/page`, { test: null, accept: '*/*' }))).toBe('private');
    // A name on the web that points at this computer: looked up, and not connected to.
    const here: Resolve = () => Promise.resolve([{ address: '127.0.0.1', family: 4 }]);
    expect(await why(get(`http://public.example:${port}/page`, { test: null, accept: '*/*', resolve: here }))).toBe('private'); // prettier-ignore
    // Also when only one of its addresses is here.
    const both: Resolve = () =>
      Promise.resolve([
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]);
    expect(await why(get(`http://public.example:${port}/page`, { test: null, accept: '*/*', resolve: both }))).toBe('private'); // prettier-ignore
    expect(asked.length).toBe(before);
  });
  test('no cookies are kept or sent, and nothing says who asks', async () => {
    await get(`${origin}/page`, { test: origin, accept: 'text/html' });
    await get(`${origin}/page`, { test: origin, accept: 'text/html' });
    const { headers } = asked.at(-1)!;
    expect(headers.cookie).toBeUndefined();
    expect(headers.referer).toBeUndefined();
    expect(headers['user-agent']).toBe('Mozilla/5.0 (compatible)');
  });
  test('a redirect is held to the same rules', async () => {
    const before = asked.filter((a) => a.url === '/secret').length;
    expect(await why(get(`${origin}/away`, { test: origin, accept: '*/*' }))).toBe('private');
    expect(await why(get(`${origin}/name`, { test: origin, accept: '*/*' }))).toBe('private');
    expect(await why(get(`${origin}/round`, { test: origin, accept: '*/*' }))).toBe('refused');
    expect(asked.filter((a) => a.url === '/secret').length).toBe(before);
  });
  test('too big, packed too big, too slow, gone', async () => {
    expect(await why(get(`${origin}/big`, { test: origin, accept: '*/*', most: 2000 }))).toBe('large');
    expect(await why(get(`${origin}/bomb`, { test: origin, accept: '*/*', most: 2000 }))).toBe('large');
    expect(await why(get(`${origin}/slow`, { test: origin, accept: '*/*', time: 300 }))).toBe('slow');
    expect(await why(get(`${origin}/none`, { test: origin, accept: '*/*' }))).toBe('gone');
  });
});
