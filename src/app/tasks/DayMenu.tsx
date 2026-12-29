/* The calendar of a task: a few days one press away, any other by its date, or none. */

import { useState } from 'react';
import { dayOf, isDay, nextWeekday, plusDays, shortDay } from '../../shared/text/days';
import { Button } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { useNow } from '../ui/useNow';

export function DayMenu({ value, onPick }: { value: string | null; onPick: (day: string | null) => void }) {
  const today = dayOf(useNow());
  // Applied with its button: a date field reports a day before the year has been typed to its end.
  const [typed, setTyped] = useState(value ?? '');
  const row = (label: string, day: string | null) => (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={day === value}
      className={`menu-row${day === value ? ' is-on' : ''}`}
      onClick={() => onPick(day)}
    >
      <Icon name={day ? 'calendar' : 'close'} size={16} />
      <span className="menu-label">{label}</span>
      {day && <span className="day-hint">{shortDay(day)}</span>}
    </button>
  );
  return (
    <div className="menu menu-small day-menu" role="menu" aria-label="Day">
      <div className="menu-section">
        {row('Today', today)}
        {row('Tomorrow', plusDays(today, 1))}
        {row('Next Monday', nextWeekday(today, 1))}
      </div>
      <form
        className="menu-section day-choose"
        onSubmit={(e) => {
          e.preventDefault();
          if (isDay(typed)) onPick(typed);
        }}
      >
        <label>
          Choose a day
          <input type="date" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <Button
          kind="secondary"
          label="Set"
          type="submit"
          disabled={!isDay(typed)}
          {...(isDay(typed) ? {} : { 'data-tip': 'Choose a day first' })}
        />
      </form>
      <div className="menu-section">{row('No day', null)}</div>
    </div>
  );
}
