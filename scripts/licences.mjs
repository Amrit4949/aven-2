/* The licence of each package that ends up in a bundle, with its text: they ask to go with their code. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function licencesOf(bundle) {
  const roots = new Set();
  for (const chunk of Object.values(bundle))
    for (const id of chunk.moduleIds ?? []) {
      const found = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id);
      if (found) roots.add(found[1]);
    }
  const all = [];
  for (const root of [...roots].sort()) {
    const about = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const file = (await readdir(root)).find((n) => /^licen[cs]e(\.|$)/i.test(n));
    if (!about.license || !file) throw new Error(`no licence found for ${about.name}`);
    const text = (await readFile(path.join(root, file), 'utf8')).replace(/\r\n/g, '\n').trim();
    all.push({ name: about.name, version: about.version, license: about.license, text });
  }
  return all;
}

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
