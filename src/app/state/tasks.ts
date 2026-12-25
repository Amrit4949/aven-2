/* What is done to tasks from Home and the Tasks page. Each change is written at once, and Ctrl+Z on the page takes
   it back. */

import type { Task } from '../../main/library/places';
import { dayLabel, dayOf } from '../../shared/text/days';
import { done as said, remember } from './actions';
import { useApp } from './app';
import { library } from './library';
import { keepTaskText } from './savers';

const refresh = () => useApp.getState().refresh();
/** A task in a few words, for what Undo says. */
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text);

async function change(id: string, part: { dueOn?: string | null; position?: number }): Promise<void> {
  await library.saveTask(id, part);
  await refresh();
}

export async function tickTask(task: Task, on: boolean): Promise<void> {
  await library.tickTask(task.id, on);
  await refresh();
  remember(`“${short(task.text)}” ${on ? 'ticked' : 'not ticked'}`, () => library.tickTask(task.id, !on));
}

export async function setDay(task: Task, dueOn: string | null, say = false): Promise<void> {
  if (dueOn === task.dueOn) return;
  await change(task.id, { dueOn });
  const what = `“${short(task.text)}”: ${dueOn ? dayLabel(dueOn, dayOf(Date.now())) : 'no day'}`;
  const back = () => library.saveTask(task.id, { dueOn: task.dueOn });
  if (say) await said(what, back);
  else remember(what, back);
}

/** Words typed over. None at all is not saved: the task keeps the words it had. */
export async function retype(task: Task, text: string): Promise<void> {
  const next = text.trim();
  if (!next || next === task.text) return;
  await keepTaskText(task.id, next);
  await refresh();
  remember(`“${short(next)}” changed`, () => library.saveTask(task.id, { text: task.text }));
}

export async function removeTask(task: Task): Promise<void> {
  await library.removeTask(task.id);
  await said(`“${short(task.text)}” deleted`, () => library.restoreTask(task.id));
}

/** Puts a task before or after another of the tasks that have no day. `list` is them as they stand. */
export async function reorder(list: Task[], id: string, beside: string, after: boolean): Promise<void> {
  const moved = list.find((t) => t.id === id);
  if (!moved || id === beside) return;
  const rest = list.filter((t) => t.id !== id);
  const at = rest.findIndex((t) => t.id === beside) + (after ? 1 : 0);
  if (at === list.indexOf(moved)) return;
  const [above, below] = [rest[at - 1]?.position, rest[at]?.position];
  let position = above === undefined ? (below ?? 0) - 1 : below === undefined ? above + 1 : (above + below) / 2;
  // After very many moves to one place no number is left between two: then each gets its place anew.
  if (position === above || position === below) {
    const all = [...rest.slice(0, at), moved, ...rest.slice(at)];
    for (const [i, t] of all.entries()) if (t.id !== id) await library.saveTask(t.id, { position: i + 1 });
    position = at + 1;
  }
  await change(id, { position });
  remember(`“${short(moved.text)}” moved`, () => library.saveTask(id, { position: moved.position }));
}
