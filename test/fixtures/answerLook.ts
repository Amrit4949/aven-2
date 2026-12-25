/* What the test of real notes says about answer tables and finding: numbers and names of kinds, never a word of
   the note. The words that are named here are this file's own list. */
import { getSchema } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { answerTables, turnTables } from '../../src/editor/commands/answers';
import { findIn } from '../../src/editor/plugins/find';
import { noteSchema } from '../../src/editor/schema';
import type { NoteDoc } from '../../src/shared/doc/types';

const schema = getSchema(noteSchema());
type Counts = Record<string, number>;
const add = (to: Counts, key: string, n = 1) => {
  to[key] = (to[key] ?? 0) + n;
};
const told = (c: Counts) =>
  Object.entries(c)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${k} ${n}`)
    .join(', ') || 'none';

const FIRST = ['correct answer', 'correct option', 'correct', 'right answer', 'solution', 'sol', 'option', 'key', 'hint', 'note', 'reason', 'statement', 'why', 'source', 'सही उत्तर', 'सही', 'व्याख्या', 'हल']; // prettier-ignore
const ANSWERS = /(^|[^\p{L}\p{M}])(answer|ans|explanation|उत्तर|व्याख्या)(?![\p{L}\p{M}])/iu;
const plain = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const words = (node: PMNode) => plain(node.textBetween(0, node.content.size, '\n', ' '));

/** With what a line begins and ends, in kinds. */
function shape(line: string): string {
  if (!line) return 'empty';
  const begins = /^[([]?[a-dA-D][)\].]/.test(line)
    ? 'an option'
    : /^[([]?[कखगघअबसद][)\].]/u.test(line)
      ? 'a Hindi option'
      : /^[([]?(i{1,3}|iv|[1-9]\d{0,2})[)\].:]/i.test(line)
        ? 'a number'
        : /^q(uestion)?\b/i.test(line)
          ? 'Q'
          : ANSWERS.test(line.slice(0, 24))
            ? 'an answer'
            : 'words';
  const ends = /[?？]["'”’)\]]*$/.test(line)
    ? '?'
    : /[?？]/.test(line)
      ? 'words after a ?'
      : (/[:.।;,)\]-]$/u.exec(line)?.[0] ?? 'words');
  return `${begins}…${ends}`;
}

const marksIn = (doc: PMNode): Counts => {
  const out: Counts = {};
  doc.descendants((n) => {
    for (const m of n.marks) add(out, m.type.name, n.isText ? n.text!.length : 1);
    if (['picture', 'recording', 'attachment', 'noteLink'].includes(n.type.name)) add(out, n.type.name);
  });
  return out;
};
/** All words in their order, without what stands between them. */
const letters = (doc: PMNode) => doc.textBetween(0, doc.content.size, '', '\uFFFC').replace(/\s+/g, '');

export interface Look {
  lines: string[];
  /** Faults: something that must not be. */
  bad: number;
  tables: number;
}

/** What "Turn answer tables" finds in this note and makes of it. */
export function answerNumbers(json: NoteDoc): Look {
  const doc = schema.nodeFromJSON(json);
  const at = new Set(answerTables(doc));
  const others: Counts = {};
  const before: Counts = {};
  let cells = 0;
  let details = 0;
  let lists = 0;
  doc.descendants((node, pos, parent, index) => {
    if (node.type.name === 'details') details += 1;
    if (node.type.name !== 'table' || node.childCount !== 1 || node.child(0).childCount !== 1) return true;
    cells += 1;
    const said = words(node);
    if (at.has(pos)) {
      const prev = index > 0 ? parent!.child(index - 1) : null;
      if (parent !== doc) lists += 1;
      let picture = false;
      prev?.descendants((n) => {
        picture ||= n.isLeaf && !n.isText && n.type.name !== 'hardBreak';
      });
      const breaks = prev?.type.name === 'paragraph' && words(prev) !== plain(prev.textContent) ? ' in lines' : '';
      add(before, !prev ? 'nothing' : prev.type.name === 'paragraph' ? `line ${shape(words(prev))}${breaks}${picture ? ' with a picture' : ''}` : prev.type.name); // prettier-ignore
    } else {
      const known = FIRST.find((w) => said.toLowerCase().startsWith(w));
      const inside = ANSWERS.exec(said);
      add(others, `${known ? `begins "${known}"` : 'begins otherwise'}${inside ? `, an answer word after ${inside.index} signs` : ''}`); // prettier-ignore
    }
    return true;
  });
  const lines = [
    `  hidden answers already ${details}, tables of one cell ${cells}, taken for answers ${at.size} (${lists} of them not at the top)`,
    `  before the answers: ${told(before)}`,
    `  not taken: ${told(others)}`,
  ];
  let bad = 0;
  if (at.size) {
    const state = EditorState.create({ schema, doc });
    const { tr } = state;
    turnTables(tr);
    const after = tr.doc;
    try {
      after.check();
    } catch {
      bad += 1;
      lines.push('  BAD: the note would not be in order');
    }
    let ours = 0;
    let made = 0;
    const visible: Counts = {};
    after.descendants((n) => {
      if (n.type.name !== 'details') return true;
      made += 1;
      const line = plain(n.child(0).textContent);
      if (line === 'Answer') ours += 1;
      add(visible, line === 'Answer' ? 'Answer' : shape(line));
      return true;
    });
    made -= details;
    const grown = letters(after).length - letters(doc).length;
    const same = JSON.stringify(marksIn(doc)) === JSON.stringify(marksIn(after));
    lines.push(
      `  turned: ${made}, visible lines ${told(visible)}; signs more than before ${grown} (6 for each "Answer")`,
      `  marks, pictures and links ${same ? 'as before' : `CHANGED: ${told(marksIn(doc))} -> ${told(marksIn(after))}`}`,
    );
    if (made !== at.size || grown !== 6 * ours || !same) bad += 1;
  }
  return { lines, bad, tables: at.size };
}

/** How often `sought` stands in the note: as the find bar counts, and counted without it, block by block. */
export function findNumbers(json: NoteDoc, sought: string): { found: number; counted: number } {
  const doc = schema.nodeFromJSON(json);
  let counted = 0;
  doc.descendants((n) => {
    if (n.isTextblock) counted += n.textBetween(0, n.content.size, '', '\uFFFC').normalize('NFC').toLowerCase().split(sought).length - 1; // prettier-ignore
    return !n.isTextblock;
  });
  return { found: findIn(doc, [sought], false).length, counted };
}

/** What a note is made of, in numbers. */
export function kindsIn(json: NoteDoc): string {
  const out: Counts = {};
  let folded = 0;
  schema.nodeFromJSON(json).descendants((n) => {
    if (n.isBlock) add(out, n.type.name);
    if (n.attrs.folded) folded += 1;
  });
  return `${told(out)}; folded in the note ${folded}`;
}

/** The note as the editor holds it, without the ids of blocks, which a note gets with its first change, and
    without empty lines at its end. */
export function bare(json: NoteDoc): string {
  const doc = schema.nodeFromJSON(json).toJSON() as NoteDoc;
  const { content } = JSON.parse(JSON.stringify(doc, (k, v) => (k === 'bid' ? undefined : v))) as NoteDoc;
  while (content.length && content.at(-1)!.type === 'paragraph' && !content.at(-1)!.content) content.pop();
  return JSON.stringify(content);
}
