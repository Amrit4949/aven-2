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

/** Which block of the note as it is now is this block of `list`; -1: it is not there, or was changed since. A block is
    known by its id. One that lost its id, as by being cut and pasted, is known by what it says, but never one that
    has another id in `list`: that is another block that says the same. */
function finder(now: DocNode[], list: DocNode[], key: Key): (block: DocNode) => number {
  const ids = new Set(list.map(bidOf).filter((id) => id !== null));
  const keys = now.map(key);
  const found = new Map<DocNode, number>();
  const taken = new Set<number>();
  const look = (block: DocNode): number => {
    const want = key(block);
    const bid = bidOf(block);
    if (bid !== null) {
      const at = now.findIndex((n) => bidOf(n) === bid);
      if (at >= 0) return keys[at] === want ? at : -1;
      return now.findIndex((n, i) => keys[i] === want && !taken.has(i) && !ids.has(bidOf(n) ?? ''));
    }
    // Several without an id may say the same: the third of them is the third, as long as none of them has gone.
    const same = list.filter((n) => bidOf(n) === null && key(n) === want);
    const there = now.flatMap((n, i) => (bidOf(n) === null && keys[i] === want ? [i] : []));
    return there.length >= same.length ? (there[same.indexOf(block)] ?? -1) : -1;
  };
  return (block) => {
    const had = found.get(block);
    if (had !== undefined) return had;
    const at = look(block);
    found.set(block, at);
    taken.add(at);
    return at;
  };
}

export function takeBack(now: NoteDoc, before: NoteDoc, after: NoteDoc, key: Key): TakenBack {
  const find = finder(now.content, after.content, key);
  /** The blocks as they are now, each with what comes back after it. */
  const places = now.content.map((node) => ({ node: node as DocNode | null, back: [] as DocNode[] }));
  const [head, tail]: [DocNode[], DocNode[]] = [[], []];
  let kept = 0;
  const removed: Step[] = [];
  for (const step of stepsOf(before.content, after.content, key)) {
    if (!step.after) {
      removed.push(step);
      continue;
    }
    const at = find(step.after);
    if (at >= 0) {
      places[at]!.node = step.before ?? null;
      continue;
    }
    // Put in by the change and gone since: nothing to take out. Written anew and changed again: it stays.
    const bid = bidOf(step.after);
    if (step.before || (bid && now.content.some((n) => bidOf(n) === bid))) kept += 1;
  }
  // Blocks the change took out come back, each after the block it stood after, unless they are back already.
  const ids = new Set(now.content.map(bidOf));
  const count = (list: DocNode[], want: string) => list.filter((n) => bidOf(n) === null && key(n) === want).length;
  const more = new Map<string, number>();
  for (const { before: block, anchor } of removed) {
    if (!block) continue;
    const bid = bidOf(block);
    if (bid !== null && ids.has(bid)) continue;
    if (bid === null) {
      const want = key(block);
      const extra = more.get(want) ?? count(now.content, want) - count(after.content, want);
      more.set(want, extra - 1);
      if (extra > 0) continue;
    }
    const at = anchor ? find(anchor) : -1;
    (anchor ? (places[at]?.back ?? tail) : head).push(block);
  }
  const content = [...head, ...places.flatMap(({ node, back }) => [...(node ? [node] : []), ...back]), ...tail];
  return { content: content.length ? content : [{ type: 'paragraph' }], kept };
}
