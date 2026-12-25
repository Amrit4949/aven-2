/* Which to-do of a note a press on the Tasks page means. The page knows it by its place among all the to-dos of
   the note and by its words; the note may have changed since the page read it. */

/** The place of the to-do meant, or -1. That at `place` if its words are still these, else one with the same words
    elsewhere: one that still needs the change before one that has it, the nearest first. */
export function findTodo(todos: { done: boolean; text: string }[], place: number, text: string, done: boolean): number {
  let best = -1;
  let score = Infinity;
  todos.forEach((t, i) => {
    if (t.text.trim() !== text) return;
    // Every one that needs the change stands before every one that does not.
    const mine = (t.done === done ? todos.length + 1 : 0) + (i === place ? 0 : Math.abs(i - place));
    if (mine < score) [best, score] = [i, mine];
  });
  return best;
}
