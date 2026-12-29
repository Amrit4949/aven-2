/* The licences of what goes into the installer: each package that ends up in a bundle, the files copied beside the
   app, and the letters. They ask to go with their code. `licences` writes the text beside one bundle (LICENSES.txt);
   `shipped` gathers all of them for Settings, About (dist/licences.json). Nothing of it is typed by hand. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** The roots of the packages whose files are in a bundle. */
export function rootsOf(bundle) {
  const roots = new Set();
  for (const chunk of Object.values(bundle))
    for (const id of chunk.moduleIds ?? []) {
      const found = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id.replace(/^\0/, ''));
      if (found) roots.add(path.resolve(found[1]));
    }
  return roots;
}

const MIT = (holder) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

export async function licenceOf(root) {
  const about = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const file = (await readdir(root)).find((n) => /^licen[cs]e(\.|$)/i.test(n));
  let license = about.license;
  let text = file && (await readFile(path.join(root, file), 'utf8')).replace(/\r\n/g, '\n').trim();
  if (about.name.startsWith('@tesseract.js-data/')) {
    // The package says MIT of its own files; the language data in it is the Tesseract project's, under Apache 2.0.
    const apache = await readFile(path.join('node_modules', 'tesseract.js-core', 'LICENSE'), 'utf8');
    license = 'Apache-2.0';
    text = `The language data is from the Tesseract project (tessdata_best), under the Apache License 2.0.\n\n${apache.replace(/\r\n/g, '\n').trim()}`;
  }
  // Some say their licence only in package.json: the standard text of it goes with them.
  if (!text && license === 'MIT') {
    const author = typeof about.author === 'string' ? about.author : about.author?.name;
    text = MIT(author ?? `the authors of ${about.name}`);
  }
  if (!license || !text) throw new Error(`no licence found for ${about.name}`);
  return { name: about.name, version: about.version, license, text };
}

export async function licencesOfRoots(roots) {
  const all = [];
  for (const root of [...roots].sort()) all.push(await licenceOf(root));
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export const licencesOf = (bundle) => licencesOfRoots(rootsOf(bundle));

export const licencesText = (all) =>
  all.map((p) => `${p.name} ${p.version} (${p.license})\n\n${p.text}\n`).join(`\n${'-'.repeat(72)}\n\n`);

/** A plugin that writes them beside the bundle it goes with, as `file`; `into` also gets them. */
export const licences = (file, into = []) => ({
  name: 'aven-licences',
  async writeBundle(options, bundle) {
    const all = await licencesOf(bundle);
    into.push(...all);
    await writeFile(path.join(options.dir, file), licencesText(all));
  },
});

/** A plugin that only notes the packages of a bundle, for `shipped`. */
export const gathering = (roots) => ({
  name: 'aven-gathering',
  generateBundle(_options, bundle) {
    for (const root of rootsOf(bundle)) roots.add(root);
  },
});

/** The package of each font file in `dist`, found by its name: a letter that comes from nowhere stops the build. */
export async function fontRoots(dist = 'dist') {
  const roots = new Set();
  const files = (await readdir(dist, { recursive: true })).filter((f) => /\.(woff2?|ttf|otf)$/.test(f));
  const sources = ['node_modules/@fontsource-variable', 'node_modules/@fontsource'];
  const known = [];
  for (const scope of sources)
    for (const name of await readdir(scope).catch(() => [])) {
      const root = path.resolve(scope, name);
      known.push(...(await readdir(path.join(root, 'files')).catch(() => [])).map((f) => [f.replace(/\.\w+$/, ''), root])); // prettier-ignore
    }
  for (const file of files) {
    // Vite adds a hash to the name: "latin-400-normal-Bm3kx.woff2".
    const name = path.basename(file).replace(/\.\w+$/, '');
    const hit = known
      .filter(([stem]) => name === stem || name.startsWith(`${stem}-`))
      .sort((a, b) => b[0].length - a[0].length)[0];
    if (!hit) throw new Error(`where the letters of ${file} come from is not known`);
    roots.add(hit[1]);
  }
  return roots;
}

/** All that goes into the installer, as dist/licences.json: `roots` are those the bundles noted, `more` the names of
    packages copied beside them. Electron brings the licences of Chromium and Node in a file of its own. */
export async function shipped(roots, more = []) {
  const all = new Set(roots);
  for (const name of more) all.add(path.resolve('node_modules', name));
  for (const root of await fontRoots()) all.add(root);
  all.add(path.resolve('node_modules', 'electron'));
  const list = await licencesOfRoots(all);
  await writeFile('dist/licences.json', `${JSON.stringify(list, null, 1)}\n`);
  return list;
}
