/* "My tasks" on Home: what is late, due today and in the next three days, then the way to all of them. What was
   ticked or added here stays in sight until Home is opened again. */

import { useState } from 'react';
import { dayLabel, dayOf, plusDays } from '../../shared/text/days';
import { useApp } from '../state/app';
import { tickTask } from '../state/tasks';
import { AddTask } from '../tasks/AddTask';
import { Tick } from '../ui/controls';
import { useNow } from '../ui/useNow';

export function HomeTasks() {
  const tasks = useApp((s) => s.tasks);
  const go = useApp((s) => s.go);
  const today = dayOf(useNow());
  const [stays, setStays] = useState<ReadonlySet<string>>(() => new Set());
  const stay = (id: string) => setStays((was) => new Set(was).add(id));
  const last = plusDays(today, 3);
  const shown = tasks
    .filter((t) => stays.has(t.id) || (t.doneAt === null && t.dueOn !== null && t.dueOn <= last))
    .sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9') || a.position - b.position);
  return (
    <section className="widget" aria-label="My tasks">
      <h2>My tasks</h2>
      <div className="card home-tasks">
        <AddTask onAdded={(t) => stay(t.id)} />
        <div className="home-task-list">
          {shown.map((t) => (
            <div className={`task${t.doneAt ? ' is-done' : ''}`} key={t.id}>
              <Tick
                done={t.doneAt !== null}
                label={t.text}
                onToggle={(on) => {
                  stay(t.id);
                  void tickTask(t, on);
                }}
              />
              <span>{t.text}</span>
              {t.dueOn && <em className={t.dueOn < today && !t.doneAt ? 'is-late' : ''}>{dayLabel(t.dueOn, today)}</em>}
            </div>
          ))}
          {!shown.length && <p className="home-none">Nothing for today and the next three days.</p>}
        </div>
        <button type="button" className="home-all" onClick={() => go({ view: 'tasks' })}>
          All tasks
        </button>
      </div>
    </section>
  );
}
