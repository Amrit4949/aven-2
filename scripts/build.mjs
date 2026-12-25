/* Builds the parts of the app: the window (dist/app), the main process and its bridge (dist/main), and the reader of
   words in pictures with all it needs (dist/ocr). */
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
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

/** The hidden page on which old notes are laid out as the old app did (dist/old-page). */
export const oldPage = {
  configFile: false,
  logLevel: 'warn',
  root: 'src/old-page',
  base: './',
  build: { outDir: '../../dist/old-page', emptyOutDir: true, target: 'chrome150', chunkSizeWarningLimit: 1500 },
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
/* Of the core only the files that read with the newer kind of language data, and not those that carry it twice. */
const CORE = /^(package\.json|LICENSE|tesseract-core(-relaxedsimd|-simd)?-lstm\.(js|wasm))$/;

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
      // tesseract.js 7.0.0 asks, under Node, for the core that also carries the older kind, whatever it is told
      // (its getCore is handed a yes or no where it looks for a number). Each such name hands on to the other.
      for (const core of ['tesseract-core', 'tesseract-core-simd', 'tesseract-core-relaxedsimd'])
        await writeFile(`${to}/${core}.js`, `module.exports = require('./${core}-lstm.js');\n`);
    } else if (name === 'tesseract.js') {
      for (const file of ['package.json', 'LICENSE.md', 'src'])
        await cp(path.join(from, file), path.join(to, file), { recursive: true });
    } else await cp(from, to, { recursive: true, filter: (file) => !/[\\/]test$/.test(file) });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await readerFiles();
  await Promise.all([build({ logLevel: 'warn' }), build(oldPage), build(reader), ...parts.map((p) => build(p))]);
}
