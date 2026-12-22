/* Builds the parts of the app: the window (dist/app), the main process and its bridge (dist/main). */
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

// Everything that Electron itself provides stays outside the bundle.
const external = ['electron', /^node:/];
const part = (entry, format, file) => ({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  build: {
    outDir: 'dist/main',
    emptyOutDir: false,
    minify: false,
    target: 'node24',
    lib: { entry, formats: [format], fileName: () => file },
    rolldownOptions: { external },
  },
});
export const parts = [part('src/main/main.ts', 'es', 'main.js'), part('src/main/preload.ts', 'cjs', 'preload.cjs')];

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await Promise.all([build({ logLevel: 'warn' }), ...parts.map((p) => build(p))]);
}
