/* The actions as the server names them to an app: made from the one list (`src/main/agent/actions.ts`) when the
   server is bundled (`scripts/ai.mjs`), so nothing of them is written twice. */
declare module 'virtual:aven-tools' {
  const tools: {
    name: string;
    description: string;
    inputSchema: { type: 'object'; properties?: Record<string, object>; required?: string[] };
    annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  }[];
  export default tools;
}
