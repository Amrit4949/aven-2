/* Settings, About: the version, where the library is, the licences of what Aven is made of, and the facts for help. */

import { app, clipboard, screen } from 'electron';
import { readFile } from 'node:fs/promises';
import { statfs } from 'node:fs/promises';
import path from 'node:path';
import type { AboutState, Licence } from '../../shared/about';
import type { CopyState } from '../../shared/drive';
import type { Copy } from '../../shared/api';
import type { Library } from '../library/library';
import { facts } from './facts';
import type { Troubles } from './troubles';

export interface AboutNeeds {
  library: () => Library;
  folder: string;
  troubles: Troubles;
  drive: () => Promise<CopyState> | CopyState;
  copies: () => Copy[];
  /** Where the build put licences.json. */
  licences: string;
}

export class About {
  constructor(private readonly needs: AboutNeeds) {}

  state(): AboutState {
    return { name: app.getName(), version: app.getVersion(), folder: this.needs.folder };
  }

  /** The text is put on the clipboard and given back, so that the person sees all that goes. */
  async copyFacts(): Promise<string> {
    const text = facts({
      name: app.getName(),
      library: this.needs.library(),
      version: app.getVersion(),
      made: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
      system: {
        name: process.platform === 'win32' ? 'Windows' : process.platform === 'darwin' ? 'Mac' : 'Linux',
        version: process.getSystemVersion(),
        arch: process.arch,
      },
      screens: screen.getAllDisplays().map((d) => ({ ...d.size, scale: d.scaleFactor })),
      free: await statfs(this.needs.folder).then(
        (s) => s.bavail * s.bsize,
        () => null,
      ),
      drive: await this.needs.drive(),
      copies: (() => {
        const all = this.needs.copies();
        return { count: all.length, newest: all[0]?.day ?? null };
      })(),
      troubles: this.needs.troubles.list(),
    });
    clipboard.writeText(text);
    return text;
  }

  async licences(): Promise<Licence[]> {
    try {
      return JSON.parse(await readFile(path.join(this.needs.licences, 'licences.json'), 'utf8')) as Licence[];
    } catch {
      return []; // Run without a build, as `npm run dev` does.
    }
  }
}
