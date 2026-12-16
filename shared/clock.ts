/** Africa/Johannesburg is UTC+2 all year. Bells and the vote day use that clock. */
export const BELL_ZONE = 'Africa/Johannesburg';

export const BELL_SLOTS = [
  { id: 'morning', hour: 10, label: 'Morning Bell' },
  { id: 'afternoon', hour: 15, label: 'Afternoon Bell' },
  { id: 'evening', hour: 20, label: 'Evening Bell' },
] as const;

export type BellSlotId = (typeof BELL_SLOTS)[number]['id'];

export function zoneDate(now: Date, timeZone = BELL_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function zoneClock(now: Date, timeZone = BELL_ZONE): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/** Epoch ms of a wall-clock bell in Johannesburg. */
export function slotStartMs(date: string, hour: number): number {
  return Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+02:00`);
}

export function banMinutes(warning: number): number {
  return 2 ** (warning - 1);
}
