const MINUTE = 60_000;

/** "Just now", "12 min ago", "9:40 am", "Yesterday", "14 Dec", "14 Dec 2025". */
export function when(at: number, now: number): string {
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (now - at < MINUTE) return 'Just now';
  if (now - at < 60 * MINUTE) return `${Math.floor((now - at) / MINUTE)} min ago`;
  if (days === 0) return new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  return new Date(at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
  });
}
