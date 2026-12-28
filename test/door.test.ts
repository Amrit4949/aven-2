/* The door on this computer, the parts that need no app: the version the extension carries, the names apps are
   called by, the pipe's name, where the data lies, what Aven is started with, and the extension file in Downloads. */

import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { actionsOf } from '../src/main/agent/actions';
import { appName, NAMELESS } from '../src/main/agent/appName';
import { addExtension, otherLines } from '../src/main/agent/extension';
import { pipeName } from '../src/main/agent/pipeDoor';
import type { Deps } from '../src/main/agent/types';
import { cleanEnv, dataFolder } from '../src/aiServer/ask';
import { DOOR_VERSION } from '../src/shared/agent/door';

describe('the version of the door', () => {
  it('is raised when the actions an extension knows are not those of Aven any more', () => {
    const shape = actionsOf({} as Deps).map((a) => [a.name, a.input, a.reads, a.destroys]);
    // Descriptions aside: an extension with older words still calls rightly.
    const bare = JSON.stringify(shape, (key, value: unknown) => (key === 'description' ? undefined : value));
    const mark = createHash('sha256').update(bare).digest('hex').slice(0, 16);
    // If this fails: raise DOOR_VERSION in src/shared/agent/door.ts, and write the new mark beside it here.
    expect([DOOR_VERSION, mark]).toEqual([2, 'ad79511d3d948555']);
  });
});

describe('the name of an app', () => {
  it('is what it gives, cut to 40 signs between whole letters, without what cannot be shown', () => {
    expect(appName('claude-ai')).toBe('Claude');
    for (const name of ['Anthropic', 'Anthropic/Desktop', 'Anthropic (tools)']) expect(appName(name)).toBe('Claude');
    expect(appName('Anthropica')).toBe('Anthropica');
    expect(appName('gemini-cli-mcp-client')).toBe('Gemini CLI');
    expect(appName('  Some\napp\u0007  ')).toBe('Some app');
    const long = appName(`App ${'क्षि'.repeat(30)}`);
    expect([...long].length).toBeLessThanOrEqual(40);
    expect(long).toBe(long.normalize());
    expect(long.endsWith('क्षि')).toBe(true);
    for (const none of ['', '   ', undefined, 7, '\u0000']) expect(appName(none), String(none)).toBe(NAMELESS);
    expect(appName('toString')).toBe('toString');
  });
});

describe('the pipe', () => {
  it('on Windows has a name of this person’s own that says nothing of them', () => {
    const name = pipeName('C:\\Users\\somebody\\AppData\\Roaming\\Aven 2', 'win32');
    expect(name).toMatch(/^\\\\\.\\pipe\\aven-[0-9a-f]{32}$/);
    expect(name).not.toContain(userInfo().username.toLowerCase() || 'no name here');
    expect(pipeName('D:\\other', 'win32')).not.toBe(name);
  });
  it('elsewhere is a socket in the data folder', () => {
    expect(pipeName('/data/Aven 2', 'linux')).toBe(path.join('/data/Aven 2', 'ai.sock'));
  });
});

describe('the server', () => {
  it('finds Aven’s data folder where Aven keeps it', () => {
    expect(dataFolder({ APPDATA: 'C:\\roaming' }, 'win32')).toBe(path.join('C:\\roaming', 'Aven 2'));
    expect(dataFolder({ XDG_CONFIG_HOME: '/c' }, 'linux')).toBe(path.join('/c', 'Aven 2'));
    expect(dataFolder({ AVEN_PROFILE: 'scratch' }, 'linux')).toBe(path.resolve('scratch'));
    expect(dataFolder({}, 'darwin')).toContain(path.join('Application Support', 'Aven 2'));
  });
  it('starts Aven without what would change how it runs', () => {
    const env = { PATH: 'p', APPDATA: 'a', ELECTRON_RUN_AS_NODE: '1', electron_enable_logging: '1', NODE_OPTIONS: '--x', npm_config_x: 'y', AVEN_PROFILE: 's' }; // prettier-ignore
    expect(cleanEnv(env)).toEqual({ PATH: 'p', APPDATA: 'a', AVEN_PROFILE: 's' });
  });
});

describe('the extension file', () => {
  let dir = '';
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'aven-ext-'));
    writeFileSync(path.join(dir, 'Aven.mcpb'), 'packed');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const downloads = () => mkdtempSync(path.join(dir, 'downloads-'));

  it('goes into Downloads under a free name and is opened; a file that is there is never touched', async () => {
    const to = downloads();
    writeFileSync(path.join(to, 'Aven.mcpb'), 'the owner’s');
    const opened: string[] = [];
    const open = async (file: string) => {
      opened.push(file);
      return '';
    };
    expect(await addExtension(dir, to, open)).toEqual({ ok: true, name: 'Aven (2).mcpb', opened: true });
    expect(await addExtension(dir, to, open)).toEqual({ ok: true, name: 'Aven (3).mcpb', opened: true });
    expect(readFileSync(path.join(to, 'Aven.mcpb'), 'utf8')).toBe('the owner’s');
    expect(readdirSync(to).sort()).toEqual(['Aven (2).mcpb', 'Aven (3).mcpb', 'Aven.mcpb']);
    expect(opened.map((f) => path.basename(f))).toEqual(['Aven (2).mcpb', 'Aven (3).mcpb']);
  });
  it('says so when nothing opens it, and when it cannot be written', async () => {
    const to = downloads();
    expect((await addExtension(dir, to, async () => 'no program')).opened).toBe(false);
    const failed = await addExtension(dir, path.join(to, 'none', 'here'), async () => '');
    expect(failed.ok).toBe(false);
    expect(failed.said).toMatch(/could not be put into Downloads/);
    expect(failed.said).not.toContain(to);
  });
  it('gives other apps the server’s own path', () => {
    const lines = JSON.parse(otherLines(dir)) as { mcpServers: { aven: { command: string; args: string[] } } };
    expect(lines.mcpServers.aven).toEqual({ command: 'node', args: [path.join(dir, 'server', 'index.cjs')] });
  });
});
