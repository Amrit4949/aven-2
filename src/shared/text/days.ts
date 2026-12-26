/* Days as this computer's clock shows them: "2026-12-31". Never made from toISOString(), whose day is the one in
   London: from midnight to half past five in India it is still yesterday there. */

const two = (n: number) => String(n).padStart(2, '0');
const written = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** The day of a moment. */
export const dayOf = (at: number | Date): string => written(new Date(at));
/** Noon of a day, so that adding days never slips over an hour that a clock left out. */
export const noon = (day: string): Date => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const at = new Date(2000, 0, 1, 12);
  at.setFullYear(y, m - 1, d);
  return at;
};
/** The day `n` days after this one. */
export function plusDays(day: string, n: number): string {
  const at = noon(day);
  at.setDate(at.getDate() + n);
  return written(at);
}
/** Whether this is a day that there is: not "2027-02-29". */
export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && written(noon(value)) === value;
/** The next weekday of this number that comes, never this day itself. Sunday is 0. */
export const nextWeekday = (day: string, weekday: number): string =>
  plusDays(day, (weekday - noon(day).getDay() + 7) % 7 || 7);

/** Where a task stands on the Tasks page. */
export type DayGroup = 'late' | 'today' | 'coming' | 'none';
export const groupOf = (dueOn: string | null, today: string): DayGroup =>
  dueOn === null ? 'none' : dueOn < today ? 'late' : dueOn === today ? 'today' : 'coming';

const SHORT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const LONG = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
/** "28 Dec". */
export const shortDay = (day: string): string => SHORT.format(noon(day));
/** "28 Dec 2026". */
export const longDay = (day: string): string => LONG.format(noon(day));
/** "Today", "Tomorrow", "Yesterday", "28 Dec", "28 Dec 2027". */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === plusDays(today, 1)) return 'Tomorrow';
  if (day === plusDays(today, -1)) return 'Yesterday';
  return (day.slice(0, 4) === today.slice(0, 4) ? SHORT : LONG).format(noon(day));
}
