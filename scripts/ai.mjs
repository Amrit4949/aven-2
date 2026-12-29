/* The server that AI apps on this computer run (src/aiServer), and the extension file Claude's desktop app installs:
     dist/ai/server/index.cjs   the server, bundled with all it uses, and the licences of that
     dist/ai/Aven.mcpb          the same with its manifest, packed by `@anthropic-ai/mcpb`, which is used only here
   The installed app has the folder dist/ai beside app.asar (scripts/installer.cjs). */
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { packExtension } from '@anthropic-ai/mcpb';
import { tsImport } from 'tsx/esm/api';
import { build } from 'vite';
import { gathering, licences } from './licences.mjs';

export const OUT = 'dist/ai';
const STAGE = 'dist/ai-build';

/** The actions, as the protocol lists them. */
export async function toolDefinitions() {
  const { actionsOf, toolsOf } = await tsImport('../src/main/agent/actions.ts', import.meta.url);
  // Only what each action is called, says and takes is read: nothing of Aven is needed to list them.
  return toolsOf(actionsOf({}));
}

const tools = (list) => ({
  name: 'aven-tools',
  resolveId: (id) => (id === 'virtual:aven-tools' ? '\0aven-tools' : null),
  load: (id) => (id === '\0aven-tools' ? `export default ${JSON.stringify(list)}` : null),
});

const server = (list, roots) => ({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  plugins: [tools(list), licences('LICENSES.txt'), gathering(roots)],
  resolve: {
    conditions: ['node', 'import'],
    alias: [{ find: '../validation/ajv-provider.js', replacement: path.resolve('src/aiServer/noAjv.ts') }],
  },
  build: {
    outDir: `${OUT}/server`,
    emptyOutDir: true,
    minify: false,
    // Claude's desktop app runs it with the Node it brings, whose version Aven cannot choose.
    target: 'node18',
    lib: { entry: 'src/aiServer/main.ts', formats: ['cjs'], fileName: () => 'index.cjs' },
    rolldownOptions: { external: [/^node:/, ...builtinModules] },
  },
});

async function manifest(list, version) {
  return {
    manifest_version: '0.2',
    name: 'aven',
    display_name: 'Aven',
    // A new door is a new extension.
    version: `${version}.0.0`,
    description: 'Find, read, make, change and delete notes in Aven, on this computer.',
    long_description:
      'Aven must be installed on this computer, with "On this computer" switched on under Settings, AI apps. Every change can be undone in Aven, and nothing is deleted for good. What an app reads goes to its company.',
    author: { name: 'Aven' },
    icon: 'icon.png',
    server: {
      type: 'node',
      entry_point: 'server/index.cjs',
      mcp_config: { command: 'node', args: ['${__dirname}/server/index.cjs'] },
    },
    tools: list.map((t) => ({ name: t.name, description: t.description.split(/(?<=\.) /)[0] })),
    compatibility: { platforms: ['win32'], runtimes: { node: '>=18.0.0' } },
  };
}

/** `roots` also gets the packages the server is bundled with, for the list of all of them. */
export async function aiFiles(roots = new Set()) {
  const list = await toolDefinitions();
  const { DOOR_VERSION } = await tsImport('../src/shared/agent/door.ts', import.meta.url);
  await rm(OUT, { recursive: true, force: true });
  await rm(STAGE, { recursive: true, force: true });
  await build(server(list, roots));
  const stage = `${STAGE}/extension`;
  await mkdir(stage, { recursive: true });
  await cp(`${OUT}/server`, `${stage}/server`, { recursive: true });
  await cp('build/icon.png', `${stage}/icon.png`);
  await writeFile(`${stage}/manifest.json`, `${JSON.stringify(await manifest(list, DOOR_VERSION), null, 2)}\n`);
  const packed = await packExtension({ extensionPath: stage, outputPath: `${OUT}/Aven.mcpb`, silent: true });
  if (!packed) throw new Error('the extension file could not be packed');
  await rm(STAGE, { recursive: true, force: true });
}
