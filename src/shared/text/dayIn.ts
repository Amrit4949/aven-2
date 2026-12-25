/* A day typed at the end of a task: "Revise the schedules tomorrow". Only these forms, only at the end, and each
   also after "on" or "by". Everything else stays as typed, so a task is never made shorter than was meant.
   "3/4" without a year needs "on" or "by": in the tasks of a student it is chapters or papers 3 and 4. */

import { dayOf, isDay, nextWeekday, plusDays } from './days';

export interface DayFound {
  /** The words without the day. */
  text: string;
  dueOn: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/* "sun", "sat" and "wed" are words of their own ("Study the sun"), so short like that they count only after
   "on" or "by". */
const AFTER_ON = new Set(['sun', 'sat', 'wed']);
const WEEKDAY = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat';

const PATTERN = new RegExp(
  '(?:^|\\s)(?<lead>(?:on|by)\\s+)?(?:' +
    '(?<near>day\\s+after\\s+tomorrow|tomorrow|today)' +
    `|(?<week>${WEEKDAY})` +
    `|(?<named>\\d{1,2})\\s+(?<month>${MONTH})(?:\\s+(?<year>\\d{4}))?` +
    '|(?<d>\\d{1,2})/(?<m>\\d{1,2})(?:/(?<y>\\d{4}))?' +
    '|(?<pd>\\d{1,2})\\.(?<pm>\\d{1,2})\\.(?<py>\\d{4})' +
    ')\\s*$',
  'i',
);

const two = (n: number) => String(n).padStart(2, '0');

/** The day with this number and month: in the year given, else the next time it comes, this day included. */
function dated(today: string, d: number, m: number, year: number | null): string | null {
  const from = year ?? Number(today.slice(0, 4));
  // 29 February comes round only every few years.
  for (let y = from; y <= (year ?? from + 8); y += 1) {
    const day = `${y}-${two(m)}-${two(d)}`;
    if (isDay(day) && (year !== null || day >= today)) return day;
  }
  return null;
}

function read(g: Record<string, string | undefined>, today: string): string | null {
  if (g.near) {
    const near = g.near.toLowerCase();
    return plusDays(today, near === 'today' ? 0 : near === 'tomorrow' ? 1 : 2);
  }
  if (g.week) {
    const word = g.week.toLowerCase();
    if (AFTER_ON.has(word) && !g.lead) return null;
    return nextWeekday(today, WEEKDAYS.indexOf(word.slice(0, 3)));
  }
  if (g.month) return dated(today, Number(g.named), MONTHS.indexOf(g.month.slice(0, 3).toLowerCase()) + 1, num(g.year));
  if (g.d && !g.y && !g.lead) return null;
  if (g.d) return dated(today, Number(g.d), Number(g.m), num(g.y));
  return dated(today, Number(g.pd), Number(g.pm), num(g.py));
}
const num = (s: string | undefined): number | null => (s ? Number(s) : null);

/** The day at the end of these words, or null. Null too where nothing would be left of them. */
export function dayIn(typed: string, now: number | Date): DayFound | null {
  const hit = PATTERN.exec(typed);
  if (!hit?.groups) return null;
  const text = typed.slice(0, hit.index).trim();
  if (!text) return null;
  const dueOn = read(hit.groups, dayOf(now));
  return dueOn ? { text, dueOn } : null;
}
