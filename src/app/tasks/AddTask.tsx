/* "Add a task", with the day that was typed with it shown beside it, and the calendar. What is typed here is kept
   until it is added, also over leaving the page and closing Aven. */

import { useState } from 'react';
import type { Task } from '../../main/library/places';
import { dayIn } from '../../shared/text/dayIn';
import { dayLabel, dayOf } from '../../shared/text/days';
import { useKept } from '../home/useKept';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { IconButton } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { Popover, useMenu } from '../ui/layers';
import { useNow } from '../ui/useNow';
import { DayMenu } from './DayMenu';

/** The words in the field this moment: the field of the next page shows them, also before they are written. */
let inField: string | null = null;

export function AddTask({ onAdded }: { onAdded?: (task: Task) => void }) {
  const { settings, setSetting, refresh } = useApp();
  const [text, keep, latest] = useKept(inField ?? String(settings.newTask ?? ''), (v) => setSetting('newTask', v));
  const setText = (words: string) => {
    inField = words;
    keep(words);
  };
  /** A day chosen from the calendar; `undefined` while the typed words decide. */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  /** A typed day that was waved away: those words stay as they are. */
  const [waved, setWaved] = useState('');
  const calendar = useMenu();
  const now = useNow();
  const whole = text.trim();
  const found = dayIn(whole, now);
  const tail = found ? whole.slice(found.text.length).trim() : '';
  const typedDay = picked === undefined && found && tail !== waved ? found : null;
  const day = picked === undefined ? (typedDay?.dueOn ?? null) : picked;

  const add = () => {
    const words = typedDay ? typedDay.text : whole;
    if (!words) return;
    const before = text;
    setText('');
    setPicked(undefined);
    setWaved('');
    // A task that could not be written comes back into the field, unless a new one is being typed there.
    void library.addTask(words, day).then(
      (task) => {
        onAdded?.(task);
        return refresh();
      },
      (e: unknown) => {
        setText(latest() || before);
        throw e;
      },
    );
  };
  return (
    <form
      className="task-add"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <Icon name="plus" size={16} />
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) {
            setPicked(undefined);
            setWaved('');
          }
        }}
        placeholder="Add a task"
        aria-label="Add a task"
      />
      {day && (
        <span className="chip day-chip">
          {dayLabel(day, dayOf(now))}
          <button
            type="button"
            aria-label="No day, and the words stay as typed"
            data-tip="No day, and the words stay as typed"
            onClick={() => {
              setPicked(undefined);
              setWaved(tail);
            }}
          >
            <Icon name="close" size={14} />
          </button>
        </span>
      )}
      <IconButton icon="calendar" label="Day" small onClick={calendar.toggle} aria-haspopup="menu" />
      {calendar.anchor && (
        <Popover at={calendar.anchor} onClose={calendar.close} placement="bottom-end">
          <DayMenu
            value={day}
            onPick={(chosen) => {
              setPicked(chosen);
              calendar.close();
            }}
          />
        </Popover>
      )}
    </form>
  );
}
