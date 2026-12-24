/* What is done to all hidden answers of a note at once: showing or hiding them, which writes nothing, and making
   them out of the one-cell answer tables of older notes, which is writing, in one undo step. */

import { Extension } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { allShown, answersIn, answersKey, type AnswerAsk } from '../plugins/hiddenAnswer';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    answers: { toggleAnswers: () => ReturnType; turnAnswerTables: () => ReturnType };
  }
}

/** A table that holds an answer begins with one of these, as a word of its own. */
const ANSWER = /^(answer|ans|explanation|उत्तर)(?![\p{L}\p{M}])/iu;
/** A line of options, "(a) 1 only" or "घ) कोई नहीं". */
const OPTION = /^[([]?([a-d]|[कखगघ]|[अबसद])[)\].]\s/iu;
/* A question mark at the end, also with the year or the examination in brackets after it. */
const QUESTION = /[?？]["'”’)\]]*\s*([([][^()[\]]{0,40}[)\]])?$/;
const asks = (line: string) => QUESTION.test(line) || OPTION.test(line);

const onlyCell = (table: PMNode): PMNode | null =>
  table.type.name === 'table' && table.childCount === 1 && table.child(0).childCount === 1
    ? table.child(0).child(0)
    : null;

const found = new WeakMap<PMNode, number[]>();
/** Where the tables of one cell that hold an answer stand. */
export function answerTables(doc: PMNode): number[] {
  let out = found.get(doc);
  if (out) return out;
  out = [];
  const details = doc.type.schema.nodes.details!;
  doc.descendants((node, pos, parent, index) => {
    const cell = onlyCell(node);
    if (cell && ANSWER.test(cell.textBetween(0, cell.content.size, '\n').normalize('NFC').trim()))
      if (parent?.canReplaceWith(index, index + 1, details)) out!.push(pos);
    return !node.isTextblock;
  });
  found.set(doc, out);
  return out;
}

/** The table at `pos` becomes a hidden answer. The line before it becomes its visible line if it asks. */
function turn(tr: Transaction, schema: Schema, pos: number): void {
  const table = tr.doc.nodeAt(pos)!;
  const cell = onlyCell(table)!;
  const $pos = tr.doc.resolve(pos);
  const index = $pos.index();
  const { details, detailsSummary, detailsContent } = schema.nodes;
  const before = index > 0 ? $pos.parent.child(index - 1) : null;
  const takes =
    before?.type.name === 'paragraph' &&
    asks(before.textContent.normalize('NFC').trim()) &&
    detailsSummary!.validContent(before.content) && // words only: a picture or a link stays where it is
    $pos.parent.canReplaceWith(index - 1, index + 1, details!);
  const box = details!.create(null, [
    detailsSummary!.create(null, takes ? before.content : schema.text('Answer')),
    detailsContent!.create(null, cell.content),
  ]);
  tr.replaceWith(takes ? pos - before.nodeSize : pos, pos + table.nodeSize, box);
}

/** Every answer table into a hidden answer. From the end, so that the places before stay as they are, and one
    inside another is done first. */
export function turnTables(tr: Transaction): void {
  for (const pos of [...answerTables(tr.doc)].reverse()) turn(tr, tr.doc.type.schema, pos);
}

export const Answers = Extension.create({
  name: 'answers',
  addCommands() {
    return {
      toggleAnswers:
        () =>
        ({ state, tr, dispatch }) => {
          if (!answersIn(state.doc).length) return false;
          if (dispatch)
            tr.setMeta(answersKey, { all: !allShown(state) } satisfies AnswerAsk).setMeta('addToHistory', false);
          return true;
        },
      turnAnswerTables:
        () =>
        ({ state, tr, dispatch }) => {
          if (!answerTables(state.doc).length) return false;
          if (dispatch) turnTables(closeHistory(tr));
          return true;
        },
    };
  },
});
