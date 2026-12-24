const MINUTE = 60_000;
// Made once: a list asks for thousands of these, and making one costs far more than using it.
const AT = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const YEAR = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** "Just now", "12 min ago", "9:40 am", "Yesterday", "14 Dec", "14 Dec 2025". */
export function when(at: number, now: number): string {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (now - at < MINUTE) return 'Just now';
  if (now - at < 60 * MINUTE) return `${Math.floor((now - at) / MINUTE)} min ago`;
  if (days === 0) return AT.format(at);
  if (days === 1) return 'Yesterday';
  return (new Date(at).getFullYear() === new Date(now).getFullYear() ? DAY : YEAR).format(at);
}
