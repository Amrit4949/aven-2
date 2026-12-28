/* One message of the protocol over Streamable HTTP, answered by the toolkit's own transport: no sessions are kept, so
   each request stands alone and nothing of one app is held for another. */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { DOOR_VERSION } from '../../../shared/agent/door';
import { INSTRUCTIONS } from '../../../shared/agent/instructions';
import type { toolsOf } from '../actions';
import { Refusal, type Answer } from '../types';

export interface Protocol {
  tools: ReturnType<typeof toolsOf>;
  call: (name: string, input: unknown) => Promise<Answer>;
}

const refused = (said: string) => ({ content: [{ type: 'text' as const, text: said }], isError: true });

export async function answerMessage(
  protocol: Protocol,
  url: string,
  headers: Record<string, string>,
  message: unknown,
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  const server = new Server(
    { name: 'aven', version: `${DOOR_VERSION}.0.0` },
    { capabilities: { tools: {} }, instructions: INSTRUCTIONS },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: protocol.tools }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      const got = await protocol.call(params.name, params.arguments ?? {});
      const picture = got.picture ? [{ type: 'image' as const, data: got.picture.data, mimeType: got.picture.mime }] : []; // prettier-ignore
      return { content: [{ type: 'text' as const, text: JSON.stringify(got.result) }, ...picture] };
    } catch (e) {
      return refused(e instanceof Refusal ? e.message : 'Aven could not do that just now.');
    }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const response = await transport.handleRequest(new Request(url, { method: 'POST', headers }), {
      parsedBody: message,
    });
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: await response.text(),
    };
  } finally {
    await server.close();
  }
}
