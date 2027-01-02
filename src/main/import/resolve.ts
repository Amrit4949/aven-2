/* What a note that was read names: pictures and files beside it, other notes, files of its own. Each place gets
   what it names, or its words where that is not there. Nothing is left that could ask for an address. */

import { stat } from 'node:fs/promises';
import type { DocNode } from '../../shared/doc/types';
import { SEPARATOR } from '../../shared/doc/headings';
import { MAX_FILE, videoName, type Taken } from '../../shared/files';
import { kindOfName, stemOf, type Ref, type Trouble } from '../../shared/import/types';
import type { Files } from '../files/files';
import { named, type Found } from './walk';

/** What stands where a note named something. */
export type Placed =
  | { as: 'picture'; id: string }
  | { as: 'recording' | 'video' | 'attachment'; id: string; name: string }
  /** `anchor`: the heading of it that is meant; one that is not there is named as the file named it. */
  | { as: 'note'; id: string; title: string; anchor: string | null }
  | { as: 'words'; words: string };

export interface Resolving {
  from: Found;
  refs: Ref[];
  /** Keeps files; null when only looked at: then ids are not real and nothing is written. */
  files: Files | null;
  /** The note that the file at this place becomes, if it is brought in too. */
  noteAt: (file: string) => string | null;
  /** The id of the heading that `#after` means in the note of that file; null: there is none. */
  headingAt: (file: string, after: string) => Promise<string | null>;
  /** Told of each file that was named: it is nothing by itself then. */
  used: (file: string, as: 'picture' | 'file') => void;
  trouble: (what: Trouble) => void;
}

/** Before the name of a video, in the Markdown Aven writes. */
const VIDEO = /^Video: /;
/** What stands after "#" in an address, as it is read. */
function afterOf(target: string): string {
  const after = target.slice(target.indexOf('#') + 1 || target.length);
  try {
    return decodeURIComponent(after);
  } catch {
    return after; // signs that are no escape stay as they are
  }
}

const DATA = /^data:([\w/+.-]+);base64,/i;

async function one(r: Ref, on: Resolving): Promise<Placed> {
  const words = (w: string): Placed => ({ as: 'words', words: w });
  const data = DATA.exec(r.target);
  if (data) {
    const bytes = Buffer.from(r.target.slice(data[0].length), 'base64');
    if (!bytes.length || bytes.length > MAX_FILE) {
      on.trouble('no-picture');
      return words(r.label || '(a picture that could not be read)');
    }
    const picture = data[1]!.startsWith('image/');
    on.used(`data ${bytes.length} ${r.target.slice(-40)}`, picture ? 'picture' : 'file');
    if (!on.files) return { as: 'picture', id: 'look' };
    const taken = await on.files.add(bytes, picture ? 'picture' : 'file');
    return taken.picture ? { as: 'picture', id: taken.id } : { as: 'attachment', id: taken.id, name: taken.name };
  }
  const after = r.image ? '' : afterOf(r.target);
  // A heading of the same note, as each line of a contents list leads to one.
  const own = r.target.startsWith('#') && after ? on.noteAt(on.from.path) : null;
  if (own) {
    const anchor = await on.headingAt(on.from.path, after);
    if (anchor) return { as: 'note', id: own, title: stemOf(on.from.path), anchor };
  }
  const file = await named(on.from, r.target);
  const other = file ? on.noteAt(file) : null;
  if (other) {
    const anchor = after ? ((await on.headingAt(file!, after)) ?? after) : null;
    return { as: 'note', id: other, title: stemOf(file!), anchor };
  }
  if (!file) {
    on.trouble(r.image ? 'no-picture' : 'no-file');
    // Its address stays in the words: nothing of the file is lost.
    const not = r.image ? 'a picture that is not there' : 'a file that is not there';
    return words(`${r.label ? `${r.label} ` : ''}(${not}: ${r.target})`);
  }
  const kind = kindOfName(file);
  const video = !r.image && VIDEO.test(r.label) && videoName(file);
  const as = r.image && kind === 'picture' ? 'picture' : video ? 'video' : kind === 'sound' ? 'recording' : 'attachment'; // prettier-ignore
  on.used(file, as === 'picture' ? 'picture' : 'file');
  const name = (video ? r.label.replace(VIDEO, '') : r.label) || file.split(/[\\/]/).pop()!;
  if (!on.files) {
    const size = (await stat(file)).size;
    if (size > MAX_FILE) on.trouble('too-large');
    return as === 'picture' ? { as, id: 'look' } : { as, id: 'look', name };
  }
  let taken: Taken | undefined;
  const got = await on.files.take([file], as !== 'picture', true);
  taken = got.files[0];
  if (!taken) {
    on.trouble(got.tooLarge.length ? 'too-large' : 'cannot-read');
    return words(name);
  }
  if (as === 'picture' && taken.picture) return { as, id: taken.id };
  return { as: as === 'picture' ? 'attachment' : as, id: taken.id, name };
}

/** The pictures of the blocks that stand for something ("aven-ref:", "aven-media:"), put right. */
export function put(
  blocks: DocNode[],
  stands: (src: string) => Placed | null,
  labels: (src: string) => string,
): DocNode[] {
  return blocks.map((n): DocNode => {
    const src = n.type === 'picture' ? String(n.attrs?.src ?? '') : '';
    const placed = src.startsWith('aven-') ? stands(src) : null;
    const marks = n.marks ? { marks: n.marks } : {};
    if (placed?.as === 'picture')
      return {
        type: 'picture',
        attrs: { id: placed.id, caption: labels(src), ...(n.attrs?.px ? { px: n.attrs.px } : {}) },
        ...marks,
      };
    if (placed?.as === 'recording' || placed?.as === 'video' || placed?.as === 'attachment')
      return { type: placed.as, attrs: { id: placed.id, name: placed.name }, ...marks };
    if (placed?.as === 'note') {
      const { id, title, anchor } = placed;
      const label = labels(src) || null;
      // "Note › Heading" is what Aven itself says of a link to a heading: it goes on saying both as they are today.
      const live = anchor !== null && Boolean(label?.includes(SEPARATOR));
      const attrs = live ? { id, title: label, label: null } : { id, title, label };
      return { type: 'noteLink', attrs: { ...attrs, ...(anchor === null ? {} : { anchor }) }, ...marks };
    }
    if (placed?.as === 'words') return { type: 'text', text: placed.words, ...marks };
    return n.content ? { ...n, content: put(n.content, stands, labels) } : n;
  });
}

/** What each ref of a note stands for, the files kept. */
export async function placedRefs(on: Resolving): Promise<Placed[]> {
  const out: Placed[] = [];
  for (const r of on.refs) out.push(await one(r, on));
  return out;
}
