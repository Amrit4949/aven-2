/* What was chosen, as a list of files to read. Folders are gone through; a folder of the files a note or a saved web
   page keeps beside it ("Title files") is only looked into for what that note names. Nothing is opened here. */

import { readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { kindOfName, type FileKind, type Problem } from '../../shared/import/types';

export interface Found {
  path: string;
  name: string;
  kind: FileKind;
  /** The folder it becomes a notebook of; null: the notebook that was chosen. */
  folder: string | null;
  /** What it names may lie under this folder. */
  root: string;
  /** It lies beside a note that may name it, and is nothing by itself. */
  beside: boolean;
}
export interface Walked {
  files: Found[];
  folders: string[];
  problems: Problem[];
}

/** Files that the computer makes by itself. */
const NOISE = /^(\..*|thumbs\.db|desktop\.ini)$/i;
/** More than this and something else than a folder of notes was chosen. */
const MOST = 20_000;

const COMPANION = /^(.*?)(?:_files| files|-files)$/i;

export async function walk(chosen: string[]): Promise<Walked> {
  const out: Walked = { files: [], folders: [], problems: [] };
  const seen = new Set<string>();
  const add = (file: Omit<Found, 'kind' | 'name'>) => {
    const name = path.basename(file.path);
    const kind = kindOfName(name);
    if (!kind) {
      if (!file.beside) out.problems.push({ name, what: 'unknown-kind' });
      return;
    }
    if (seen.has(file.path)) return;
    seen.add(file.path);
    out.files.push({ ...file, name, kind });
  };

  const into = async (dir: string, root: string, folder: string | null, beside: boolean, deep: number) => {
    let list;
    try {
      list = await readdir(dir, { withFileTypes: true });
    } catch {
      out.problems.push({ name: path.basename(dir), what: 'cannot-read' });
      return;
    }
    list.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    const notes = new Set(
      list.filter((e) => e.isFile() && /\.(md|markdown|html?)$/i.test(e.name)).map((e) => e.name.replace(/\.[^.]+$/, '')), // prettier-ignore
    );
    for (const entry of list) {
      if (out.files.length >= MOST) return;
      if (NOISE.test(entry.name)) continue;
      const full = path.join(dir, entry.name);
      // A link that leads elsewhere is not followed: what was chosen is what is read.
      if (entry.isSymbolicLink()) {
        const real = await realpath(full).catch(() => null);
        const rootReal = await realpath(root);
        const inside = real?.startsWith(rootReal + path.sep) && (await stat(real).catch(() => null))?.isFile();
        if (inside) add({ path: full, root, folder, beside });
        else out.problems.push({ name: entry.name, what: 'cannot-read' });
        continue;
      }
      if (entry.isDirectory()) {
        const stem = COMPANION.exec(entry.name)?.[1];
        // The export of one notebook keeps its files in a folder "files".
        const companion = beside || (stem !== undefined && notes.has(stem)) || (entry.name === 'files' && notes.size > 0); // prettier-ignore
        if (deep < 12) await into(full, root, companion ? folder : entry.name, companion, deep + 1);
      } else if (entry.isFile()) add({ path: full, root, folder, beside });
    }
  };

  for (const item of chosen) {
    // By its one true name, as `named` answers: a folder reached by a link, or by a short name of Windows, would
    // else make two files of one.
    const full = await realpath(item).catch(() => path.resolve(item));
    const facts = await stat(full).catch(() => null);
    if (facts?.isDirectory()) await into(full, full, null, false, 0);
    else if (facts?.isFile()) add({ path: full, root: path.dirname(full), folder: null, beside: false });
    else out.problems.push({ name: path.basename(full), what: 'cannot-read' });
  }
  out.folders = [...new Set(out.files.filter((f) => f.folder && !f.beside).map((f) => f.folder!))];
  return out;
}

/** The file that `target` in a note of `from` means: beside it, or under what was chosen. Null: there is none, or
    it lies elsewhere. */
export async function named(from: Found, target: string): Promise<string | null> {
  let rel = target.split(/[?#]/)[0]!;
  try {
    rel = decodeURIComponent(rel);
  } catch {
    // Signs that are no escape stay as they are.
  }
  rel = rel.replace(/\\/g, '/');
  if (!rel || rel.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(rel)) return null;
  const dir = path.dirname(from.path);
  const tries = [path.join(dir, rel)];
  // The old Aven's copy in Drive keeps "notes" and "attachments" side by side.
  if (rel.startsWith('attachments/')) tries.push(path.join(dir, '..', rel));
  for (const candidate of tries) {
    const real = await realpath(candidate).catch(() => null);
    if (!real || !(await stat(real)).isFile()) continue;
    const under = [dir, from.root];
    if (rel.startsWith('attachments/')) under.push(path.join(dir, '..', 'attachments'));
    for (const folder of under) {
      const top = await realpath(folder).catch(() => null);
      if (top && real.startsWith(top + path.sep)) return real;
    }
  }
  return null;
}
