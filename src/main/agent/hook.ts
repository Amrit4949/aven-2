/* The way in for app tests: the actions as they are, in the running app. There only with AVEN_PROFILE, as the other
   stand-ins of tests are (AVEN_AI_URL, AVEN_WEB_URL): a test's folder, never the owner's. */

import type { AgentDoor } from '../../shared/agent';
import type { Agent } from './agent';

export function testHook(env: NodeJS.ProcessEnv, agent: Agent, on: Record<string, unknown> = globalThis): void {
  if (!env.AVEN_PROFILE) return;
  on.avenAgent = async (door: AgentDoor, app: unknown, name: unknown, input: unknown) => {
    try {
      return { ok: true, ...(await agent.call(door, app, name, input)) };
    } catch (e) {
      return { ok: false, said: e instanceof Error ? e.message : String(e) };
    }
  };
}
