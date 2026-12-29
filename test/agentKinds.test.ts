/* Nothing is lost through Markdown (decision 3, phase 13b): each kind of block and mark is written anew through
   `edit_note` with its own Markdown, and either comes back as it was or is refused with what would be lost. And what
   stands around the list: an old library, what an app is told when something fails, the switches and the test hook. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Agent } from '../src/main/agent/agent';
import { Apps } from '../src/main/agent/apps';
import { blockKey } from '../src/main/agent/content';
import { testHook } from '../src/main/agent/hook';
import { Library } from '../src/main/library/library';
import { mend } from '../src/main/library/recover';
import { migrate, MIGRATIONS } from '../src/main/library/schema';
import { AGENT_OFF } from '../src/shared/agent';
import type { DocMark, DocNode } from '../src/shared/doc/types';
import { fill } from './fixtures/study';
import { makeKit, p, rows, t, type Kit } from './fixtures/agentKit';

let kit: Kit;
beforeEach(() => {
  kit = makeKit();
});
afterEach(() => {
  expect(kit.failures).toEqual([]);
  kit.close();
});

/** Writes a block anew with its own Markdown. Null: it came back the same. Else the words of the refusal. */
async function again(block: DocNode): Promise<string | null> {
  const id = kit.lib.createNote({ doc: { type: 'doc', content: [p('first', t('x')), block] } }).id;
  kit.lib.saveComment(id, { id: 'c9', quote: 'q', text: 'a comment' });
  const [, shown] = (await kit.call('read_note', { note: id })).blocks as { block: string; markdown: string }[];
  const before = blockKey(kit.lib.readNote(id).doc.content[1]!);
  try {
    await kit.call('edit_note', { note: id, rev: 1, edits: [{ do: 'replace', block: shown!.block, markdown: shown!.markdown || ' ' }] }); // prettier-ignore
  } catch (e) {
    const said = (e as Error).message;
    // Written over by itself it "changes nothing": it came back the same.
    if (said.includes('changes nothing')) return null;
    return said;
  }
  expect(blockKey(kit.lib.readNote(id).doc.content[1]!)).toBe(before);
  return null;
}
const marked = (mark: DocMark) => p('m', t('Some '), t('words in बीच', mark), t(' here'));
const list = (type: string, item: string, attrs?: Record<string, unknown>): DocNode => ({ type, ...(attrs ? { attrs } : {}), content: [{ type: item, ...(item === 'taskItem' ? { attrs: { checked: true } } : {}), content: [p(null, t('one'))] }, { type: item, ...(item === 'taskItem' ? { attrs: { checked: false } } : {}), content: [p(null, t('दो'))] }] }); // prettier-ignore

const marks: DocMark[] = [
  { type: 'bold' },
  { type: 'italic' },
  { type: 'strike' },
  { type: 'underline' },
  { type: 'underline', attrs: { color: 'blue' } },
  { type: 'code' },
  { type: 'superscript' },
  { type: 'subscript' },
  { type: 'highlight', attrs: { color: 'yellow' } },
  { type: 'highlight', attrs: { color: 'orange' } },
  { type: 'textStyle', attrs: { color: 'purple' } },
  { type: 'textStyle', attrs: { size: 24 } },
  { type: 'textStyle', attrs: { size: 12, color: 'grey' } },
  { type: 'link', attrs: { href: 'https://example.org/a_(b)' } },
  { type: 'ring', attrs: { color: 'green' } },
  { type: 'comment', attrs: { id: 'c9' } },
];
const blocks: [string, DocNode][] = [
  ...[1, 2, 3].map((level): [string, DocNode] => [
    `heading ${level}`,
    { type: 'heading', attrs: { level }, content: [t('Title # of भाग')] },
  ]),
  ['heading folded', { type: 'heading', attrs: { level: 1, folded: true }, content: [t('Old')] }],
  ['bullets', list('bulletList', 'listItem')],
  ['numbers from 7', list('orderedList', 'listItem', { start: 7 })],
  ['to-dos', list('taskList', 'taskItem')],
  ['quote', { type: 'blockquote', content: [p(null, t('a')), p(null, t('b'))] }],
  ...['note', 'tip', 'warning', 'question'].map((kind): [string, DocNode] => [
    `callout ${kind}`,
    { type: 'callout', attrs: { kind }, content: [p(null, t('c')), list('bulletList', 'listItem')] },
  ]),
  [
    'hidden answer',
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [t('Q '), t('bold', { type: 'bold' })] },
        { type: 'detailsContent', content: [p(null, t('A')), list('orderedList', 'listItem')] },
      ],
    },
  ],
  ['code', { type: 'codeBlock', attrs: { language: 'ts' }, content: [t('a < b\n  **not bold**\n<div>')] }],
  [
    'table',
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', content: [p(null, t('H|1'))] },
            { type: 'tableHeader', content: [p(null, t('H2'))] },
          ],
        },
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [p(null, t('a', { type: 'bold' }), { type: 'hardBreak' }, t('b'))] },
            { type: 'tableCell', content: [p(null)] },
          ],
        },
      ],
    },
  ],
  ['rule', { type: 'horizontalRule' }],
  ['line break', p('b', t('one'), { type: 'hardBreak' }, t('two'))],
  [
    'link to a note',
    p('n', t('See '), { type: 'noteLink', attrs: { id: null, title: 'Money Bill', anchor: null, label: null } }),
  ],
  [
    'link with a name and a place',
    p('n', { type: 'noteLink', attrs: { id: null, title: 'T', anchor: 'h1', label: 'the bill "as" it was' } }),
  ],
  [
    'web picture',
    p('w', { type: 'picture', attrs: { id: null, src: 'https://example.org/x y.png', caption: 'a [chart]' } }),
  ],
  ['empty line', p('e')],
  ['bold with its space', p('s', t('very ', { type: 'bold' }), t('important'))],
  ['joiners', p('j', t('क्‍षेत्र और र्‌य'))],
  ['signs', p('x', t('*not* _this_ # nor [that](x) <b> | ==yet== ~~no~~ \\ 1. no'))],
];
const refusedKinds: [string, DocNode, RegExp][] = [
  ['pen marks', marked({ type: 'ink', attrs: { id: 'i', color: 'red', strokes: [] } }), /pen marks/],
  ['a drawing', { type: 'drawing', attrs: { height: 360 } }, /a drawing/],
  [
    'merged cells',
    {
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', attrs: { colspan: 2 }, content: [p(null, t('a'))] }] },
      ],
    },
    /merged cells/,
  ],
  [
    'coloured cells',
    {
      type: 'table',
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', attrs: { fill: 'red' }, content: [p(null, t('a'))] }] },
      ],
    },
    /colours/,
  ],
  [
    'set widths',
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [{ type: 'tableHeader', attrs: { colwidth: [200] }, content: [p(null, t('a'))] }],
        },
      ],
    },
    /widths/,
  ],
  [
    'a table without a head row',
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p(null, t('a'))] }] }] },
    /cannot say/,
  ],
  ['spaces at the start', p('z', t('    four')), /cannot say/],
];

describe('each kind of block and mark', () => {
  it.each(marks.map((m) => [`${m.type} ${JSON.stringify(m.attrs ?? {})}`, m]))(
    '%s comes back as it was',
    async (_n, mark) => {
      expect(await again(marked(mark))).toBeNull();
    },
  );
  it.each(blocks)('%s comes back as it was', async (_n, block) => {
    expect(await again(block)).toBeNull();
  });
  it.each(refusedKinds)('%s is refused, and says so', async (_n, block, why) => {
    const said = await again(block);
    expect(said).toMatch(why);
    expect(said).toMatch(/replace_words or format_text/);
  });
});

describe('around the list', () => {
  it('a library of the version in main opens with every row as it was, and only the new table comes', () => {
    const dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'agent-old-'));
    try {
      const lib = new Library(dir);
      fill(lib);
      lib.close();
      // Migrations only add: taking the newer table and indexes away again gives the shape of that version.
      const db = new DatabaseSync(path.join(dir, 'library.db'));
      db.exec('DROP TABLE ai_changes; DROP INDEX notes_pinned; DROP INDEX notes_clipped; PRAGMA user_version = 6;');
      const seen = () =>
        (db.prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'find_%' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]); // prettier-ignore
      const schema = seen();
      const tables = schema.filter((s) => (s as { sql?: string }).sql?.startsWith('CREATE TABLE') || s.name === 'find').map((s) => s.name); // prettier-ignore
      const all = () => tables.map((name) => JSON.stringify(db.prepare(`SELECT * FROM ${name}`).all(), (_k, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v))); // prettier-ignore
      const before = all();
      db.close();
      const now = new Library(dir);
      now.close();
      const after = new DatabaseSync(path.join(dir, 'library.db'));
      expect(tables.map((name) => JSON.stringify(after.prepare(`SELECT * FROM ${name}`).all(), (_k, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v)))).toEqual(before); // prettier-ignore
      expect(after.prepare('PRAGMA user_version').get()).toEqual({ user_version: MIGRATIONS.length });
      const names = (after.prepare("SELECT name FROM sqlite_master WHERE name NOT LIKE 'find_%' AND sql IS NOT NULL ORDER BY name").all() as { name: string }[]).map((x) => x.name); // prettier-ignore
      expect(names.filter((n) => !schema.some((s) => s.name === n))).toEqual(['ai_changes', 'ai_changes_by_app', 'ai_changes_by_signin', 'ai_changes_by_time', 'notes_clipped', 'notes_pinned']); // prettier-ignore
      after.close();
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
  });

  it('the step to the new table only makes new things', () => {
    const step = MIGRATIONS[6]!.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const part of step.split(';').map((s) => s.trim()).filter(Boolean)) expect(part).toMatch(/^CREATE (TABLE|INDEX) /); // prettier-ignore
    const db = new DatabaseSync(':memory:');
    migrate(db);
    db.close();
  });

  it('a library of the second session gains only the two new columns, its changes as made on this computer', () => {
    const dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'agent-v7-'));
    try {
      const made = new Library(dir);
      made.close();
      const db = new DatabaseSync(path.join(dir, 'library.db'));
      db.exec('DROP INDEX ai_changes_by_signin; ALTER TABLE ai_changes DROP COLUMN signin; ALTER TABLE ai_changes DROP COLUMN door; DROP INDEX notes_pinned; DROP INDEX notes_clipped; PRAGMA user_version = 7;'); // prettier-ignore
      db.prepare("INSERT INTO ai_changes (id, at, app, action, noteId, what, undo) VALUES ('x', 1, 'Claude', 'pin_note', NULL, 'Pinned it', '{}')").run(); // prettier-ignore
      const before = db.prepare('SELECT id, at, app, action, noteId, what, undo, after, undoneAt, undoneBy FROM ai_changes').all(); // prettier-ignore
      db.close();
      new Library(dir).close();
      const after = new DatabaseSync(path.join(dir, 'library.db'));
      expect(after.prepare('SELECT id, at, app, action, noteId, what, undo, after, undoneAt, undoneBy FROM ai_changes').all()).toEqual(before); // prettier-ignore
      expect(after.prepare('SELECT door, signin FROM ai_changes').all()).toEqual([{ door: 'here', signin: null }]);
      after.close();
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
    const step = MIGRATIONS[7]!.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const part of step.split(';').map((s) => s.trim()).filter(Boolean)) expect(part).toMatch(/^(ALTER TABLE ai_changes ADD COLUMN|CREATE INDEX) /); // prettier-ignore
  });

  it('mending a damaged library keeps what AI apps did, and its "Undo" still works', async () => {
    await kit.call('pin_note', { note: kit.ids.money });
    const damaged = path.join(kit.dir, 'damaged.db');
    kit.lib.db.exec(`VACUUM INTO '${damaged.replace(/'/g, "''")}'`);
    const other = new Library(path.join(kit.dir, 'Mended'));
    mend(other, damaged, null);
    expect(other.aiChanges(10)).toEqual(kit.lib.aiChanges(10));
    other.close();
  });

  it('a failure is told without a path or an error’s words', async () => {
    const id = kit.ids.money;
    kit.lib.close();
    const said = await kit.call('read_note', { note: id }).catch((e: Error) => e.message);
    expect(said).toMatch(/^Aven could not do that/);
    expect(said).not.toContain(kit.dir);
    expect(said).not.toMatch(/sqlite|database|Error|\bat\b/i);
    expect(kit.failures).toHaveLength(1);
    kit.failures.length = 0;
    kit.lib = new Library(path.join(kit.dir, 'Library'));
  });

  it('the switches are off at first and after a damaged file, and stay as set', () => {
    const file = path.join(kit.dir, 'other.json');
    expect(new Apps(file).state()).toEqual({ here: false, online: false, apps: [] });
    const apps = new Apps(file);
    apps.turn('online', true);
    apps.letIn('one', 'Gemini', 'a-client');
    expect(new Apps(file).state()).toMatchObject({ here: false, online: true, apps: [{ name: 'Gemini' }] });
    expect(readFileSync(file, 'utf8')).not.toContain(kit.dir);
    writeFileSync(file, '{"here": tr');
    expect(new Apps(file).state()).toEqual({ here: false, online: false, apps: [] });
  });

  it('an online app can be let only read, and disconnected', async () => {
    kit.agent.turn('online', true);
    await kit.call('list_tags', {}, 'Gemini', 'online');
    const app = () => kit.agent.state().apps.find((a) => a.name === 'Gemini')!;
    kit.agent.readOnly(app().id, true);
    expect(await kit.call('pin_note', { note: kit.ids.money }, 'Gemini', 'online').catch((e: Error) => e.message)).toBe('The owner lets this app only read.'); // prettier-ignore
    await kit.call('list_tags', {}, 'Gemini', 'online');
    const before = rows(kit.lib);
    kit.apps.disconnect(app().id);
    expect(kit.agent.state().apps.map((a) => a.name)).not.toContain('Gemini');
    // Without its record nothing is answered to it.
    expect(await kit.agent.call('online', 'Gemini', 'list_tags', {}, 'in-Gemini').catch((e: Error) => e.message)).toMatch(/not let in any more/); // prettier-ignore
    expect(rows(kit.lib)).toEqual(before);
  });

  it('a change still waiting is not made once AI apps are switched off', async () => {
    const before = rows(kit.lib);
    let make: (() => unknown) | null = null;
    const waiting = new Agent({
      library: () => kit.lib,
      apps: kit.apps,
      // A window that holds the change until it is asked for.
      window: { change: (_note: string, plan: () => unknown) => new Promise((_done, fail) => (make = () => { try { plan(); } catch (e) { fail(e); } })), show: async () => undefined, closed: () => undefined } as never, // prettier-ignore
      wrote: () => undefined,
      failed: (e) => kit.failures.push(e),
      keepPicture: async () => '',
      fetchPicture: async (url) => ({ bytes: new Uint8Array(), url }),
      folders: () => [],
      shrink: async () => null,
    });
    const call = waiting.call('here', 'Claude', 'pin_note', { note: kit.ids.money });
    // It has come as far as the window, and waits there.
    while (!make) await new Promise((done) => setImmediate(done));
    waiting.turn('here', false);
    (make as () => unknown)();
    await expect(call).rejects.toThrow(AGENT_OFF);
    expect(rows(kit.lib)).toEqual(before);
  });

  it('the test hook is there only with AVEN_PROFILE', async () => {
    const without: Record<string, unknown> = {};
    testHook({}, kit.agent, without);
    testHook({ AVEN_PROFILE: '' }, kit.agent, without);
    expect(without).toEqual({});
    const on: Record<string, unknown> = {};
    testHook({ AVEN_PROFILE: kit.dir }, kit.agent, on);
    const hook = on.avenAgent as (...args: unknown[]) => Promise<{ ok: boolean }>;
    expect((await hook('here', 'Claude', 'list_tags', {})).ok).toBe(true);
  });
});
