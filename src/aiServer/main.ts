/* The server of the protocol that Claude's desktop app and others run over stdio (phase 13b). It does nothing
   alone: it says which actions there are, and passes each call to Aven through the pipe. Written for Node 18 and
   later, and bundled with what it uses, so it needs nothing installed.

   Nothing but the protocol goes to stdout. The app keeps stderr in its logs, so nothing of a note, a title, a path or
   the secret may ever reach it: every other way of writing there is shut. */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import process from 'node:process';
import tools from 'virtual:aven-tools';
import { DOOR_VERSION, REQUEST_MOST, SAID } from '../shared/agent/door';
import { INSTRUCTIONS } from '../shared/agent/instructions';
import { ask, dataFolder } from './ask';

/* eslint-disable no-console */
for (const way of ['log', 'info', 'warn', 'error', 'debug', 'trace'] as const) console[way] = () => undefined;
/* eslint-enable no-console */
process.removeAllListeners('warning');
const stop = () => {
  process.stderr.write("Aven's server had an error and stopped.\n");
  process.exit(1);
};
process.on('uncaughtException', stop);
process.on('unhandledRejection', stop);

const folder = dataFolder(process.env);
const server = new Server(
  { name: 'aven', version: `${DOOR_VERSION}.0.0` },
  { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
);
const refused = (said: string) => ({ content: [{ type: 'text' as const, text: said }], isError: true });

server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  if (!tools.some((t) => t.name === params.name)) return refused('There is no such action.');
  const app = server.getClientVersion()?.name ?? '';
  const request = { door: DOOR_VERSION, app, name: params.name, input: params.arguments ?? {} };
  if (Buffer.byteLength(JSON.stringify(request)) > REQUEST_MOST) return refused(SAID.large);
  const got = await ask(folder, request).catch(() => ({ ok: false as const, said: SAID.failed }));
  if (!got.ok) return refused(got.said);
  const picture = got.picture ? [{ type: 'image' as const, data: got.picture.data, mimeType: got.picture.mime }] : [];
  return { content: [{ type: 'text' as const, text: JSON.stringify(got.result) }, ...picture] };
});

// It ends when the app closes its stdin, whatever still waits.
const end = () => process.exit(0);
process.stdin.on('end', end);
process.stdin.on('close', end);
process.stdout.on('error', end);
server.onclose = end;
void server.connect(new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: 4 * REQUEST_MOST }));
