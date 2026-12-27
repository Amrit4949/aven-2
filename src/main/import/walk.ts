/* What was chosen, as a list of files to read. Folders are gone through; a folder of the files a note or a saved web
   page keeps beside it ("Title files") is only looked into for what that note names. Nothing is opened here. */

import { lstat, readdir, realpath, stat } from 'node:fs/promises';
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
/** And so many things of any kind: a whole disk was chosen. */
const MOST_SEEN = 200_000;
const DEEPEST = 12;

const COMPANION = /^(.*?)(?:_files| files|-files)$/i;

/** Whether a file lies in a folder, both by their true names. The folder may be a whole disk ("E:\\"). */
export function liesIn(
  file: string,
  folder: string,
  on: Pick<typeof path, 'relative' | 'isAbsolute' | 'sep'> = path,
): boolean {
  const rel = on.relative(folder, file);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${on.sep}`) && !on.isAbsolute(rel);
}

/** Whether it is a link that leads elsewhere. A list of a folder calls a file or folder of OneDrive a link too. */
const isLink = async (full: string) => (await lstat(full).catch(() => null))?.isSymbolicLink() ?? true;

export async function walk(chosen: string[], stop: () => boolean = () => false): Promise<Walked> {
  const out: Walked = { files: [], folders: [], problems: [] };
  const seen = new Set<string>();
  let met = 0;
  let many = false;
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
      if (many || stop()) return;
      if (out.files.length >= MOST || (met += 1) > MOST_SEEN) {
        many = true;
        out.problems.push({ name: path.basename(root) || root, what: 'too-many' });
        return;
      }
      if (NOISE.test(entry.name)) continue;
      const full = path.join(dir, entry.name);
      // A link that leads elsewhere is not followed: what was chosen is what is read.
      const linked = entry.isSymbolicLink();
      if (linked && (await isLink(full))) {
        const real = await realpath(full).catch(() => null);
        const inside = real && liesIn(real, await realpath(root)) && (await stat(real).catch(() => null))?.isFile();
        if (inside) add({ path: full, root, folder, beside });
        else out.problems.push({ name: entry.name, what: 'cannot-read' });
        continue;
      }
      const facts = linked ? await stat(full).catch(() => null) : entry;
      if (facts?.isDirectory()) {
        const stem = COMPANION.exec(entry.name)?.[1];
        // The export of one notebook keeps its files in a folder "files".
        const companion = beside || (stem !== undefined && notes.has(stem)) || (entry.name === 'files' && notes.size > 0); // prettier-ignore
        if (deep < DEEPEST) await into(full, root, companion ? folder : entry.name, companion, deep + 1);
        else out.problems.push({ name: entry.name, what: 'too-deep' });
      } else if (facts?.isFile()) add({ path: full, root, folder, beside });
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
    // Only beside a folder "notes", and only a folder that stands there itself: a link could lead anywhere.
    const beside = path.join(dir, '..', 'attachments');
    if (rel.startsWith('attachments/') && /^notes$/i.test(path.basename(dir)) && !(await isLink(beside)))
      under.push(beside);
    for (const folder of under) {
      const top = await realpath(folder).catch(() => null);
      if (top && liesIn(real, top)) return real;
    }
  }
  return null;
}
