/* Taking one change back in a note that was changed since: block by block. A block that stands as the change left it
   goes back to what it was; a block that was changed again since stays as it is now, and is counted. Nothing that was
   written after the change is taken out. */

import type { DocNode, NoteDoc } from '../doc/types';

/** Whether two blocks say the same. */
export type Key = (block: DocNode) => string;

interface Step {
  /** The block as the change left it; absent where the change took one out. */
  after?: DocNode;
  /** The block as it was; absent where the change put one in. */
  before?: DocNode;
  /** Of a block taken out: the block before it, as the change left it. */
  anchor?: DocNode;
}

const bidOf = (n: DocNode) => (typeof n.attrs?.bid === 'string' ? n.attrs.bid : null);

/** The longest run of blocks that both have, in order: the places that the change did not touch. */
export function matched(a: string[], b: string[]): [number, number][] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const out: [number, number][] = [];
  for (let i = 0; i < start; i += 1) out.push([i, i]);
  const [n, m] = [a.length - start - end, b.length - start - end];
  if (n && m && n * m <= 4_000_000) {
    const best = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i -= 1)
      for (let j = m - 1; j >= 0; j -= 1)
        best[i]![j] = a[start + i] === b[start + j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!); // prettier-ignore
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[start + i] === b[start + j]) out.push([start + i++, start + j++]);
      else if (best[i + 1]![j]! >= best[i]![j + 1]!) i += 1;
      else j += 1;
    }
  }
  for (let k = end - 1; k >= 0; k -= 1) out.push([a.length - 1 - k, b.length - 1 - k]);
  return out;
}

/** What the change did, one block at a time. A block taken out and one put in its place, of the same kind or with the
    same id, are one block written anew. */
export function stepsOf(before: DocNode[], after: DocNode[], key: Key): Step[] {
  const same = matched(before.map(key), after.map(key));
  const steps: Step[] = [];
  let [i, j] = [0, 0];
  for (const [a, b] of [...same, [before.length, after.length] as [number, number]]) {
    const gone = before.slice(i, a);
    const came = after.slice(j, b);
    const left = [...gone];
    const pairs: Step[] = came.map((n) => {
      let at = bidOf(n) ? left.findIndex((g) => bidOf(g) === bidOf(n)) : -1;
      if (at < 0) at = left.findIndex((g) => g.type === n.type);
      return at < 0 ? { after: n } : { after: n, before: left.splice(at, 1)[0] };
    });
    steps.push(...pairs);
    for (const g of left) {
      const at = before.indexOf(g);
      // The nearest block before it that is still there, as the change left it.
      let anchor: DocNode | undefined;
      for (let k = at - 1; k >= 0 && !anchor; k -= 1) {
        const kept = same.find(([x]) => x === k);
        if (kept) anchor = after[kept[1]];
        else anchor = pairs.find((p) => p.before === before[k])?.after;
      }
      steps.push({ before: g, ...(anchor ? { anchor } : {}) });
    }
    [i, j] = [a + 1, b + 1];
  }
  return steps;
}

export interface TakenBack {
  content: DocNode[];
  /** Blocks of the change that were changed again since, and stay as they are now. */
  kept: number;
}

export function takeBack(now: NoteDoc, before: NoteDoc, after: NoteDoc, key: Key): TakenBack {
  let content = [...now.content];
  let kept = 0;
  /** Where a block stands now: by what it says, first where its id says. */
  const find = (block: DocNode): number => {
    const want = key(block);
    const bid = bidOf(block);
    const byId = bid ? content.findIndex((n) => bidOf(n) === bid) : -1;
    if (byId >= 0 && key(content[byId]!) === want) return byId;
    return content.findIndex((n) => key(n) === want);
  };
  const removed: Step[] = [];
  for (const step of stepsOf(before.content, after.content, key)) {
    if (!step.after) {
      removed.push(step);
      continue;
    }
    const at = find(step.after);
    if (at < 0) {
      // Put in by the change and gone since: nothing to take out. Written anew and changed again: it stays.
      const bid = bidOf(step.after);
      if (step.before || (bid && content.some((n) => bidOf(n) === bid))) kept += 1;
      continue;
    }
    if (step.before) content[at] = step.before;
    else content.splice(at, 1);
  }
  // Blocks the change took out come back, each after the block it stood after.
  for (const { before: block, anchor } of removed) {
    if (!block || find(block) >= 0) continue;
    const at = anchor ? find(anchor) : -1;
    if (!anchor) content = [block, ...content];
    else if (at >= 0) content.splice(at + 1, 0, block);
    else content.push(block);
  }
  return { content: content.length ? content : [{ type: 'paragraph' }], kept };
}
