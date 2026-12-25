/* "Tidy up" by hand: the chosen paragraphs, or all of the note. Only paragraphs that stand by themselves are
   looked at: lists, tables, callouts and hidden answers stay as they are, and so do empty lines between parts. */

import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import type { DocNode } from '../../shared/doc/types';
import { joinRuns } from '../../shared/paste/broken';
import { tidy } from '../../shared/text/tidy';

const bare = (blocks: DocNode[]): string =>
  JSON.stringify(blocks, (key, value: unknown) => (key === 'bid' ? undefined : value));

interface Run {
  from: number;
  to: number;
  nodes: PMNode[];
}

/** The runs of written paragraphs among the blocks that the selection touches; all blocks if nothing is chosen. */
function runs(state: EditorState): Run[] {
  const { from, to, empty } = state.selection;
  const out: Run[] = [];
  let run: Run | null = null;
  state.doc.forEach((node, pos) => {
    const chosen = empty || (pos < to && pos + node.nodeSize > from);
    if (!chosen || node.type.name !== 'paragraph' || !node.content.size) {
      run = null;
      return;
    }
    if (!run) out.push((run = { from: pos, to: pos, nodes: [] }));
    run.nodes.push(node);
    run.to = pos + node.nodeSize;
  });
  return out;
}

/** The change that tidies, or null if nothing would change. */
export function tidyChange(state: EditorState): Transaction | null {
  const tr = state.tr;
  for (const run of runs(state).reverse()) {
    const was = run.nodes.map((n) => n.toJSON() as DocNode);
    const now = tidy(joinRuns(was));
    if (bare(now) === bare(was)) continue;
    try {
      const nodes = now.map((n) => state.schema.nodeFromJSON(n));
      nodes.forEach((n) => n.check());
      tr.replaceWith(run.from, run.to, nodes);
    } catch {
      // Left as it is, rather than made into something the note cannot hold.
    }
  }
  return tr.docChanged ? tr : null;
}
