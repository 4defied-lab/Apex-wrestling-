export const PPV_HOUR = 19;

export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Next Sunday at 19:00 in local time. If that moment has passed, the Sunday after. */
export function nextSundayShow(now: Date): Date {
  const target = new Date(now.getTime());
  const daysUntil = (7 - target.getDay()) % 7;
  target.setDate(target.getDate() + daysUntil);
  target.setHours(PPV_HOUR, 0, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 7);
  }
  return target;
}

export function formatCountdown(target: Date, now: Date): string {
  const ms = Math.max(0, target.getTime() - now.getTime());
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / (60 * 24));
  const hours = Math.floor((minutes % (60 * 24)) / 60);
  const mins = minutes % 60;
  return `${days}d ${hours}h ${mins}m`;
}
