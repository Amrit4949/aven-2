/* One task on the Tasks page: tick, words (press to type over them; Enter keeps, Escape does not), day, and ⋯. */

import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react';
import type { Task } from '../../main/library/places';
import { dayLabel } from '../../shared/text/days';
import { beforeClosing, useApp } from '../state/app';
import { removeTask, retype, setDay, tickTask } from '../state/tasks';
import { IconButton, Tick } from '../ui/controls';
import { menuAt, Popover, useLayer, type Anchor } from '../ui/layers';
import { Menu } from '../ui/Menu';
import { onlyWindowLeft } from '../ui/onlyWindowLeft';
import { DayMenu } from './DayMenu';

interface Props {
  task: Task;
  today: string;
  /** The heading over the row says its day already. */
  daySaid?: boolean;
  drag?: HTMLAttributes<HTMLDivElement> | undefined;
  /** Told before it is ticked or unticked, so that the page can leave it where it is. */
  onTick: (task: Task, done: boolean) => void;
}

export function TaskRow({ task, today, daySaid, drag, onTick }: Props) {
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState<{ at: Anchor; page: 'main' | 'day' } | null>(null);
  const words = useRef<HTMLButtonElement>(null);
  /** After a key the focus goes back to the words. At once, as they are drawn again: given a moment later it
      could be taken out of another field, and end a word being composed there. */
  const giveBack = useRef(false);
  useLayoutEffect(() => {
    if (editing || !giveBack.current) return;
    giveBack.current = false;
    if (document.activeElement === document.body) words.current?.focus();
  }, [editing]);
  const openNote = useApp((s) => s.openNote);
  const done = task.doneAt !== null;
  const close = () => setMenu(null);
  const day = (at: Anchor) => setMenu({ at, page: 'day' });
  return (
    <div
      className={`task task-full${done ? ' is-done' : ''}`}
      data-task={task.id}
      onContextMenu={(e) => !editing && setMenu({ at: menuAt(e), page: 'main' })}
      {...(editing ? {} : drag)}
    >
      <Tick
        done={done}
        label={task.text}
        onToggle={(on) => {
          onTick(task, on);
          void tickTask(task, on);
        }}
      />
      {editing ? (
        <Retype
          task={task}
          end={(byKey) => {
            giveBack.current = byKey;
            setEditing(false);
          }}
        />
      ) : (
        <button type="button" className="task-text" ref={words} onClick={() => setEditing(true)}>
          {task.text}
        </button>
      )}
      {task.dueOn && !daySaid ? (
        <button
          type="button"
          className="task-day"
          aria-label={`Day: ${dayLabel(task.dueOn, today)}`}
          data-tip="Change the day"
          onClick={(e) => day(e.currentTarget)}
        >
          {dayLabel(task.dueOn, today)}
        </button>
      ) : (
        <IconButton
          icon="calendar"
          label={task.dueOn ? `Day: ${dayLabel(task.dueOn, today)}` : 'Day'}
          small
          onClick={(e) => day(e.currentTarget)}
        />
      )}
      <IconButton
        icon="more"
        label="Options for this task"
        small
        aria-haspopup="menu"
        onClick={(e) => setMenu({ at: e.currentTarget, page: 'main' })}
      />
      {menu && (
        <Popover at={menu.at} onClose={close} placement="bottom-end">
          {menu.page === 'day' ? (
            <DayMenu
              value={task.dueOn}
              onPick={(chosen) => {
                close();
                void setDay(task, chosen);
              }}
            />
          ) : (
            <Menu
              label="This task"
              className="menu-small"
              sections={[
                {
                  rows: [
                    {
                      icon: 'pen',
                      label: 'Edit',
                      onPick: () => {
                        close();
                        setEditing(true);
                      },
                    },
                    { icon: 'calendar', label: 'Day', sub: true, onPick: () => setMenu({ at: menu.at, page: 'day' }) },
                    {
                      icon: 'notes',
                      label: 'Open its note',
                      off: !task.noteId,
                      why: 'This task was not made from a note',
                      onPick: () => {
                        close();
                        if (task.noteId) openNote(task.noteId);
                      },
                    },
                  ],
                },
                {
                  rows: [
                    {
                      icon: 'trash',
                      label: 'Delete',
                      danger: true,
                      onPick: () => {
                        close();
                        void removeTask(task);
                      },
                    },
                  ],
                },
              ]}
            />
          )}
        </Popover>
      )}
    </div>
  );
}

/** The words while they are typed over. Enter or leaving keeps them, Escape does not. */
function Retype({ task, end }: { task: Task; end: (byKey: boolean) => void }) {
  const [typed, setTyped] = useState(task.text);
  const field = useRef<HTMLInputElement>(null);
  const over = useRef(false);
  const finish = (keep: boolean, byKey: boolean) => {
    if (over.current) return;
    over.current = true;
    end(byKey);
    // From the field itself: leaving it ends a word that is still composed, and that word counts.
    if (keep) void retype(task, field.current?.value ?? typed);
  };
  const last = useRef(finish);
  useEffect(() => {
    last.current = finish;
  });
  useLayer(() => finish(false, true));
  useEffect(() => {
    field.current?.focus();
    // Words half typed are kept also when the window closes, or one goes to another page.
    const keep = () => last.current(true, false);
    const el = field.current;
    beforeClosing.add(keep);
    return () => {
      beforeClosing.delete(keep);
      if (el && !over.current) {
        over.current = true;
        void retype(task, el.value);
      }
    };
    // oxlint-disable-next-line react/exhaustive-deps -- once for this field
  }, []);
  return (
    <input
      ref={field}
      className="task-edit"
      aria-label="The task"
      value={typed}
      onChange={(e) => setTyped(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.key !== 'Enter') return;
        e.preventDefault();
        finish(true, true);
      }}
      onBlur={(e) => {
        if (!onlyWindowLeft(e)) finish(true, false);
      }}
    />
  );
}
