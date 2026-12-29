/* Builds the parts of the app: the window (dist/app), the main process and its bridge (dist/main), the reader of words
   in pictures with all it needs (dist/ocr), and what AI apps on this computer are given (dist/ai, see ai.mjs). */
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { aiFiles } from './ai.mjs';
import { gathering, licences, shipped } from './licences.mjs';

// Everything that Electron itself provides stays outside the bundle.
const external = ['electron', /^node:/];
const part = (entry, format, file, plugins = [], alias = []) => ({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  plugins,
  resolve: { conditions: ['node', 'import'], alias },
  build: {
    outDir: 'dist/main',
    emptyOutDir: false,
    minify: false,
    target: 'node24',
    lib: { entry, formats: [format], fileName: () => file },
    rolldownOptions: { external },
  },
});
/* The main process takes in the parts of the protocol's toolkit that the online door uses; their licences stand beside
   it. The toolkit's checker of answers to questions is left out, as in the server (see ai.mjs): the door asks nothing. */
const noAjv = { find: '../validation/ajv-provider.js', replacement: path.resolve('src/aiServer/noAjv.ts') };
export const parts = [
  part('src/main/main.ts', 'es', 'main.js', [licences('LICENSES.txt')], [noAjv]),
  part('src/main/preload.ts', 'cjs', 'preload.cjs'),
];

/** The hidden page on which old notes are laid out as the old app did (dist/old-page). */
export const oldPage = {
  configFile: false,
  logLevel: 'warn',
  root: 'src/old-page',
  base: './',
  build: { outDir: '../../dist/old-page', emptyOutDir: true, target: 'chrome150', chunkSizeWarningLimit: 1500 },
};

/** The hidden page that notes are printed from (dist/print). */
export const printPage = {
  configFile: false,
  logLevel: 'warn',
  root: 'src/print',
  base: './',
  build: { outDir: '../../dist/print', emptyOutDir: true, target: 'chrome150', chunkSizeWarningLimit: 1500 },
};

/** The hidden page that reads files and web pages that are brought in (dist/read-page). */
export const readPage = {
  configFile: false,
  logLevel: 'warn',
  root: 'src/read-page',
  base: './',
  build: { outDir: '../../dist/read-page', emptyOutDir: true, target: 'chrome150', chunkSizeWarningLimit: 1500 },
};

/* The reader of words in pictures. The installed app keeps this folder outside app.asar, so everything it loads
   lies in it: the library that reads, its core and the two languages. Nothing of it is ever fetched from the web. */
const OCR = 'dist/ocr';
export const reader = {
  ...part('src/main/ocr/reader.ts', 'cjs', 'reader.cjs'),
  build: {
    ...part('src/main/ocr/reader.ts', 'cjs', 'reader.cjs').build,
    outDir: OCR,
    rolldownOptions: { external: [...external, 'tesseract.js'] },
  },
};
/* What the library loads, of the packages it depends on. The rest are for a web page, or are never asked for. */
const NEEDS = ['tesseract.js', 'tesseract.js-core', 'bmp-js', 'is-url', 'regenerator-runtime', 'wasm-feature-detect'];
/* Of the core only the files that read with the newer kind of language data, and not those that carry it twice.
   Not the "relaxed SIMD" one either: what it works out may differ from one processor to the next, and a slide read
   well on one computer should be read the same on another. */
const CORE = /^(package\.json|LICENSE|tesseract-core(-simd)?-lstm\.(js|wasm))$/;
/* Every other name the library may ask for, and the file that answers to it. Under Node, tesseract.js 7.0.0 asks
   for the core that also carries the older kind, whatever it is told (its getCore is handed a yes or no where it
   looks for a number). */
const STAND_INS = {
  'tesseract-core': 'tesseract-core-lstm',
  'tesseract-core-simd': 'tesseract-core-simd-lstm',
  'tesseract-core-relaxedsimd': 'tesseract-core-simd-lstm',
  'tesseract-core-relaxedsimd-lstm': 'tesseract-core-simd-lstm',
};

export async function readerFiles() {
  await rm(OCR, { recursive: true, force: true });
  await mkdir(`${OCR}/lang`, { recursive: true });
  await cp('src/main/ocr/worker.cjs', `${OCR}/worker.cjs`);
  for (const lang of ['eng', 'hin'])
    await cp(
      `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
      `${OCR}/lang/${lang}.traineddata.gz`,
    );
  for (const name of NEEDS) {
    const from = `node_modules/${name}`;
    const to = `${OCR}/node_modules/${name}`;
    if (name === 'tesseract.js-core') {
      await mkdir(to, { recursive: true });
      for (const file of await readdir(from)) if (CORE.test(file)) await cp(`${from}/${file}`, `${to}/${file}`);
      for (const [asked, given] of Object.entries(STAND_INS))
        await writeFile(`${to}/${asked}.js`, `module.exports = require('./${given}.js');\n`);
    } else if (name === 'tesseract.js') {
      for (const file of ['package.json', 'LICENSE.md', 'src'])
        await cp(path.join(from, file), path.join(to, file), { recursive: true });
    } else await cp(from, to, { recursive: true, filter: (file) => !/[\\/]test$/.test(file) });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // The sign by the clock, beside the main process that shows it.
  await mkdir('dist/main', { recursive: true });
  await cp('build/icon.png', 'dist/main/icon.png');
  await readerFiles();
  // What ends up in each bundle is noted, for the list of licences.
  const roots = new Set();
  await aiFiles(roots);
  const noted = (config) => ({ ...config, plugins: [...(config.plugins ?? []), gathering(roots)] });
  await Promise.all([
    build({ logLevel: 'warn', plugins: [gathering(roots)] }),
    build(noted(oldPage)),
    build(noted(printPage)),
    build(noted(readPage)),
    build(noted(reader)),
    ...parts.map((p) => build(noted(p))),
  ]);
  await shipped(roots, [...NEEDS, '@tesseract.js-data/eng', '@tesseract.js-data/hin']);
}
