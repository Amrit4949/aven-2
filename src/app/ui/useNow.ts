/* The time, to the minute. Anything that says "4 min ago" or "Good morning" uses this,
   so it stays true while the window is open for days. */

import { useSyncExternalStore } from 'react';

const MINUTE = 60_000;
const everyMinute = (changed: () => void) => {
  const timer = setInterval(changed, 5_000);
  return () => clearInterval(timer);
};
const minute = () => Math.floor(Date.now() / MINUTE) * MINUTE;

export function useNow(): number {
  return useSyncExternalStore(everyMinute, minute);
}
