/* What the tests of the door on this computer share (phase 13b): a client of the toolkit that starts the server as an
   AI app does, a knock at the pipe past it, the extension file unpacked and read as its manifest says, the Aven that
   the server started, and every action once, each change taken back. */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { unpackExtension, validateManifest } from '@anthropic-ai/mcpb';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fresh, hello, proofOf, readShown } from '../../src/shared/agent/proof.ts';
import { gif } from '../fixtures/pictures.ts';

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** The Node the server is run with: GitHub's machines give one of version 18, the oldest it is written for. */
export const NODE = process.env.AVEN_NODE18 || process.execPath;

/** Unpacks the extension file and answers how it says its server is started. */
export async function unpacked(file, into) {
  const ok = await unpackExtension({ mcpbPath: file, outputDir: into, silent: true });
  const manifestPath = path.join(into, 'manifest.json');
  const valid = ok && validateManifest(manifestPath);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const { command, args } = manifest.server.mcp_config;
  return {
    valid,
    manifest,
    command,
    args: args.map((a) => a.replace('${__dirname}', into)),
    files: readdirSync(into, { recursive: true }).map(String).sort(),
  };
}

/** An AI app: it starts the server, gives its name, and calls the actions. It gives the server only the few variables
    such an app gives, and besides them what would make Aven start as plain Node, which the server must take away. */
export async function connectApp({ args, env = {}, name = 'claude-ai' }) {
  const screen = Object.fromEntries(['DISPLAY', 'XAUTHORITY'].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))); // prettier-ignore
  const transport = new StdioClientTransport({
    command: NODE,
    args,
    env: { ...getDefaultEnvironment(), ...screen, ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--no-warnings', ...env },
    stderr: 'pipe',
  });
  let errors = '';
  transport.stderr.on('data', (d) => {
    errors += d;
  });
  const client = new Client({ name, version: '1.0.0' });
  let broken = 0;
  client.onerror = () => {
    broken += 1;
  };
  await client.connect(transport);
  const call = async (tool, input = {}) => {
    const r = await client.callTool({ name: tool, arguments: input }, undefined, { timeout: 120_000 });
    const words = r.content.find((c) => c.type === 'text')?.text ?? '';
    const picture = r.content.find((c) => c.type === 'image');
    return r.isError ? { ok: false, said: words } : { ok: true, result: JSON.parse(words), picture };
  };
  return { client, call, errors: () => errors, broken: () => broken, close: () => client.close() };
}

/** Speaks to the pipe: `say` gets each line that comes (null once connected) and answers what to send. How much came
    back until the pipe was closed, and how long it took. */
export const knock = (pipe, say, ms = 10_000) =>
  new Promise((done) => {
    const began = Date.now();
    let came = '';
    let read = 0;
    const next = (line) => {
      const words = say(line);
      if (words) socket.write(words);
    };
    const socket = net.connect(pipe, () => next(null));
    const end = () => {
      clearTimeout(timer);
      socket.destroy();
      done({ came, ms: Date.now() - began });
    };
    const timer = setTimeout(end, ms);
    socket.on('data', (d) => {
      came += d;
      for (let at = came.indexOf('\n', read); at >= 0; at = came.indexOf('\n', read)) {
        const line = came.slice(read, at);
        read = at + 1;
        next(line);
      }
    });
    socket.on('error', () => undefined);
    socket.on('close', end);
  });

/** What an app says that knows `secret`, and then `request`. */
export const knowing = (pipe, secret, request) => {
  const mine = fresh();
  return (line) => {
    if (line === null) return `${hello(mine)}\n`;
    const shown = readShown(line);
    return shown && `${proofOf('app', secret, pipe, mine, shown.aven)}\n${request}`;
  };
};
/** All that one learns who does not know the secret: that Aven does. */
export const nothingTold = (came) => /^([0-9a-f]{64} [0-9a-f]{64}\n)?$/.test(came);

/** The processes of the Aven that runs on this folder (Linux), or all of this program (Windows, where a test cannot
    read another process's folder: it is run only where no other starts one meanwhile). */
export function avens(profile, image) {
  if (process.platform === 'win32') {
    const list = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    return [...list.stdout.matchAll(/^"[^"]+","(\d+)"/gm)].map((m) => Number(m[1]));
  }
  return readdirSync('/proc')
    .filter((n) => /^\d+$/.test(n))
    .filter((n) => {
      try {
        const env = readFileSync(`/proc/${n}/environ`, 'utf8').split('\0');
        return env.includes(`AVEN_PROFILE=${profile}`) && /electron|aven/i.test(readFileSync(`/proc/${n}/cmdline`, 'utf8').split('\0')[0]); // prettier-ignore
      } catch {
        return false;
      }
    })
    .map(Number);
}

/** Ends an Aven as closing its window does, and waits until it has gone. */
export async function endAven(find) {
  const win = process.platform === 'win32';
  for (const pid of find()) {
    if (win) spawnSync('taskkill', ['/PID', String(pid)]);
    else
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // Gone already.
      }
  }
  for (let i = 0; i < 100 && find().length; i += 1) await pause(100);
  for (const pid of find()) {
    if (win) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
    else process.kill(pid, 'SIGKILL');
  }
  await pause(500);
  return find().length === 0;
}

const NOTE = `## Money bills

A Money Bill is defined in Article 110. धन विधेयक लोक सभा में ही आता है।

| House | Days |
| --- | --- |
| Rajya Sabha | 14 |

<details><summary>Who decides?</summary>

The Speaker decides.

</details>

- [ ] revise the Finance Bill`;

/** Every action an app has, once, through the door, on notes it makes itself; each change taken back by "undo_change"
    and the note held against what it was, to the byte. `sql` reads the library's file. */
export async function everyAction({ app, check, sql, file }) {
  const called = new Set();
  const call = async (tool, input) => {
    called.add(tool);
    const r = await app.call(tool, input);
    if (!r.ok) process.stdout.write(`     ${tool}: ${r.said}\n`);
    return r;
  };
  const result = async (tool, input) => (await call(tool, input)).result ?? {};
  const book = await call('make_notebook', { name: 'Door polity' });
  check('a notebook is made', book.ok);
  const spare = await result('make_note', { title: 'Made and taken back', markdown: 'x' });
  check('a note is made and taken back', (await call('undo_change', { change: spare.change })).ok && sql('SELECT trashedAt FROM notes WHERE id = ?', spare.note)[0].trashedAt !== null); // prettier-ignore
  const { note } = await result('make_note', { title: 'Door: money', markdown: NOTE, notebook: 'Door polity', tags: ['door/polity'] }); // prettier-ignore

  const row = () => sql('SELECT title, doc, notebookId, pinnedAt, trashedAt FROM notes WHERE id = ?', note)[0];
  const state = () =>
    JSON.stringify([
      row(),
      sql('SELECT tag FROM note_tags WHERE noteId = ? ORDER BY tag', note),
      sql('SELECT quote, text, doneAt FROM comments WHERE noteId = ? ORDER BY id', note),
      sql('SELECT text, dueOn, doneAt FROM tasks WHERE noteId = ? AND deletedAt IS NULL ORDER BY id', note),
    ]);
  const read = () => result('read_note', { note });
  const rev = async () => (await read()).rev;
  /** One change, seen to change something, then taken back, to the byte. */
  const back = async (tool, input, what = tool) => {
    const was = state();
    const r = await call(tool, input);
    const changed = r.ok && state() !== was;
    const undone = r.ok && (await call('undo_change', { change: r.result.change })).ok;
    check(`${what}: made and taken back to the byte`, changed && undone && state() === was, `${r.ok} ${changed} ${undone}`); // prettier-ignore
  };

  const found = await result('search_notes', { words: 'धन विधेयक', notebook: 'Door polity' });
  check('search finds it by its Hindi words', found.total === 1 && found.notes[0].id === note, JSON.stringify(found.total)); // prettier-ignore
  const first = await read();
  const bid = (words) => first.blocks.find((b) => b.markdown.includes(words))?.block;
  const [heading, body, last] = [bid('## Money bills'), bid('Article 110'), bid('revise the Finance')];
  check('read gives each block its id and Markdown, the table and the hidden answer too', heading && body && last && bid('| Rajya Sabha') && bid('<summary>'), JSON.stringify(first.blocks.map((b) => b.markdown.slice(0, 20)))); // prettier-ignore

  const edits = async (list) => ({ note, rev: await rev(), edits: list });
  await back('edit_note', await edits([{ do: 'replace', block: body, markdown: 'A **Money Bill**, anew. नया।' }]), 'a block written anew'); // prettier-ignore
  await back('edit_note', await edits([{ do: 'before', block: body, markdown: 'Put before.' }]), 'a block put before');
  await back('edit_note', await edits([{ do: 'after', block: body, markdown: '- [ ] put after' }]), 'a block put after'); // prettier-ignore
  await back('edit_note', await edits([{ do: 'remove', block: last }]), 'a block taken out');
  const quote = async () => ({ note, rev: await rev(), block: body, words: 'Money Bill' });
  await back('replace_words', { ...(await quote()), with: 'Finance Bill' });
  for (const format of ['bold', 'italic', 'underline', 'strike', 'highlight', 'superscript', 'subscript', 'code', 'link']) // prettier-ignore
    await back('format_text', { ...(await quote()), format, ...(format === 'link' ? { link: 'https://example.org/' } : {}) }, `format_text ${format}`); // prettier-ignore
  await back('add_comment', { ...(await quote()), text: 'Check Article 109.' });
  const comment = await call('add_comment', { ...(await quote()), text: 'Kept comment.' });
  check('a comment begins with the app’s name', sql('SELECT text FROM comments WHERE noteId = ?', note).some((c) => c.text === 'Claude: Kept comment.')); // prettier-ignore
  const commentId = (await read()).comments.find((c) => c.text === 'Claude: Kept comment.')?.comment;
  check('and can be marked done', comment.ok && Boolean(commentId));
  await back('comment_done', { comment: commentId });
  await back('add_picture', { note, rev: await rev(), data: Buffer.from(gif(40, 30)).toString('base64') }, 'add_picture from bytes'); // prettier-ignore
  const picture = await result('add_picture', { note, rev: await rev(), file, caption: 'From a folder' });
  const looked = await call('look_at_picture', { note, picture: picture.picture });
  check('a picture from the Pictures folder is added and seen', Boolean(looked.picture?.data) && /^image\/(png|jpeg)$/.test(looked.picture?.mimeType), looked.said); // prettier-ignore
  await back('add_task', { text: 'A made-up task', day: '2026-12-31', note });
  const task = (await read()).tasks.length;
  const kept = await result('add_task', { text: 'Kept task', note });
  check('a task is added', (await read()).tasks.length === task + 1);
  await back('tick_task', { task: kept.task });
  await back('rename_note', { note, rev: await rev(), title: 'Door: renamed' });
  await call('make_notebook', { name: 'Door history' });
  await back('move_note', { note, notebook: 'Door history' });
  await back('tag_note', { note, tag: 'door/revise' });
  await back('untag_note', { note, tag: 'door/polity' });
  await back('pin_note', { note });
  await back('delete_note', { note });
  await call('delete_note', { note });
  await back('restore_note', { note });
  await call('restore_note', { note });

  const books = await result('list_notebooks');
  check(
    'the notebooks are listed',
    books.notebooks.some((b) => b.name === 'Door polity'),
  );
  check(
    'the tags are listed',
    (await result('list_tags')).tags.some((t) => t.tag === 'door/polity'),
  );
  check(
    'the newest notes are listed',
    (await result('recent_notes', { limit: 3 })).notes.some((n) => n.id === note),
  );
  check('the due tasks are listed', Array.isArray((await result('due_tasks')).tasks));
  const history = await result('note_history', { note });
  check('History says which app changed it', history.versions.some((v) => v.why === 'before Claude changed it'), JSON.stringify(history.versions.slice(0, 2))); // prettier-ignore
  check('the note is shown in the window', (await call('show_note', { note })).ok);
  const { tools } = await app.client.listTools();
  const missed = tools.map((t) => t.name).filter((n) => !called.has(n));
  check(`every one of the ${tools.length} actions was called`, missed.length === 0, missed.join(' '));
  return { note };
}
