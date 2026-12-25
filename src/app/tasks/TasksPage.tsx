/* All that is to be done in one place: the tasks by their day, the to-dos that stand in notes, and what was done
   in the last thirty days. */

import { useMemo, useState, type ReactNode } from 'react';
import type { Task } from '../../main/library/places';
import { dayLabel, dayOf, groupOf, noon, plusDays, type DayGroup } from '../../shared/text/days';
import { useApp } from '../state/app';
import { reorder, setDay } from '../state/tasks';
import { dragged, dropOn, type Rules } from '../ui/drag';
import { Icon } from '../ui/Icon';
import { useNow } from '../ui/useNow';
import { AddTask } from './AddTask';
import { NoteTodoList } from './NoteTodoList';
import { TaskRow } from './TaskRow';

/** Ticked tasks are listed under Done for so many days. */
const DONE_DAYS = 30;
const WEEKDAY = new Intl.DateTimeFormat('en-IN', { weekday: 'long' });

/** By day, then in their own order. */
const byDay = (a: Task, b: Task) => (a.dueOn ?? '').localeCompare(b.dueOn ?? '') || a.position - b.position;

/** Of the tasks ticked or unticked since the page was opened: when each was done before that, null for not. Each
    stays where it was. */
type Stays = Map<string, number | null>;

export function TasksPage() {
  const tasks = useApp((s) => s.tasks);
  const now = useNow();
  const today = dayOf(now);
  const [stays, setStays] = useState<Stays>(() => new Map());
  const [folded, setFolded] = useState(true);
  const [dragging, setDragging] = useState<string | null>(null);
  const onTick = (task: Task) => setStays((was) => (was.has(task.id) ? was : new Map(was).set(task.id, task.doneAt)));
  /** When it counts as done on this page. */
  const doneAt = (t: Task) => (stays.has(t.id) ? stays.get(t.id)! : t.doneAt);

  const groups = useMemo(() => {
    const out: Record<DayGroup, Task[]> = { late: [], today: [], coming: [], none: [] };
    for (const t of tasks)
      if ((stays.has(t.id) ? stays.get(t.id) : t.doneAt) === null) out[groupOf(t.dueOn, today)].push(t);
    out.late.sort(byDay);
    out.today.sort(byDay);
    out.coming.sort(byDay);
    out.none.sort((a, b) => a.position - b.position);
    return out;
  }, [tasks, stays, today]);
  const since = noon(plusDays(today, -DONE_DAYS)).setHours(0, 0, 0, 0);
  const done = tasks.filter((t) => (doneAt(t) ?? 0) >= since).sort((a, b) => doneAt(b)! - doneAt(a)!);

  const find = (id: string) => tasks.find((t) => t.id === id);
  /** A task dropped here gets this day. */
  const toDay = (day: string): Rules => ({
    'aven/task': {
      spot: (id) => (find(id) && find(id)!.dueOn !== day ? 'on' : null),
      drop: (id) => {
        const task = find(id);
        if (task) void setDay(task, day, true);
      },
    },
  });
  const drag = (t: Task, group: DayGroup) => {
    if (t.doneAt !== null) return undefined;
    const mine = dragged('aven/task', t.id);
    const rules: Rules =
      group === 'none'
        ? {
            'aven/task': {
              // Only the tasks without a day have an order of their own.
              spot: (id, upper) => (id !== t.id && find(id)?.dueOn === null ? (upper ? 'before' : 'after') : null),
              drop: (id, spot) => void reorder(groups.none, id, t.id, spot === 'after'),
            },
          }
        : group === 'late'
          ? {}
          : toDay(t.dueOn!);
    return {
      ...mine,
      ...dropOn(rules),
      onDragStart: (e: React.DragEvent) => {
        mine.onDragStart(e);
        // After the drag has taken its picture of the row.
        setTimeout(() => setDragging(t.id));
      },
      onDragEnd: () => {
        mine.onDragEnd();
        setDragging(null);
      },
    };
  };
  const rows = (list: Task[], group: DayGroup, daySaid = group === 'today' || group === 'coming') =>
    list.map((t) => (
      <TaskRow key={t.id} task={t} today={today} daySaid={daySaid} onTick={onTick} drag={drag(t, group)} />
    ));
  const open = (list: Task[]) => list.filter((t) => t.doneAt === null).length;
  const group = (name: string, list: Task[], body: ReactNode, drop?: Rules, show = list.length > 0) =>
    show && (
      <section className="task-group" aria-label={name} {...(drop && dropOn(drop))}>
        <h2>
          {name} <span className="tnum">{open(list)}</span>
        </h2>
        <div className="card">
          {body}
          {!list.length && <p className="task-drop">Drop a task here</p>}
        </div>
      </section>
    );
  const coming = [...new Set(groups.coming.map((t) => t.dueOn!))];
  const carried = dragging ? find(dragging) : undefined;

  return (
    <div className="home tasks-page" onDrop={() => setDragging(null)}>
      <header className="home-head">
        <h1>Tasks</h1>
      </header>
      <div className="card task-new">
        <AddTask />
      </div>
      {group('Late', groups.late, rows(groups.late, 'late'))}
      {group(
        'Today',
        groups.today,
        rows(groups.today, 'today'),
        toDay(today),
        // While a task is carried, an empty Today or Coming is there to take it.
        groups.today.length > 0 || Boolean(carried && carried.dueOn !== today),
      )}
      {group(
        'Coming',
        groups.coming,
        coming.map((day) => (
          <div key={day} {...dropOn(toDay(day))}>
            <h3>
              {dayLabel(day, today)}
              <span>{WEEKDAY.format(noon(day))}</span>
            </h3>
            {rows(
              groups.coming.filter((t) => t.dueOn === day),
              'coming',
            )}
          </div>
        )),
        toDay(plusDays(today, 1)),
        groups.coming.length > 0 || Boolean(carried && !(carried.dueOn && carried.dueOn > today)),
      )}
      {group('No day', groups.none, rows(groups.none, 'none'))}
      <NoteTodoList />
      {done.length > 0 && (
        <section className="task-group" aria-label="Done">
          <h2>
            <button type="button" aria-expanded={!folded} onClick={() => setFolded(!folded)}>
              Done <span className="tnum">{done.length}</span>
              <Icon name={folded ? 'right' : 'down'} size={14} />
            </button>
          </h2>
          {!folded && <div className="card">{rows(done, 'late')}</div>}
        </section>
      )}
    </div>
  );
}
