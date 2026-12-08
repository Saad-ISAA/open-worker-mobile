/** The desktop's simple schedule: a time of day and a repeat, as a 5-field cron. */
export type Repeat = 'daily' | 'weekdays' | 'weekends';

const DOW: Record<Repeat, string> = { daily: '*', weekdays: '1-5', weekends: '0,6' };

export function toCron(time: string, repeat: Repeat): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${min} ${h} * * ${DOW[repeat]}`;
}

/** Parses what toCron writes; anything else falls back to 09:00 daily, as the desktop does. */
export function fromCron(cron: string | undefined): {
  time: string;
  repeat: Repeat;
  custom: boolean;
} {
  const m = /^(\d{1,2}) (\d{1,2}) \* \* (\*|1-5|0,6)$/.exec((cron ?? '').trim());
  if (!m) return { time: '09:00', repeat: 'daily', custom: !!cron };
  const repeat = (Object.keys(DOW) as Repeat[]).find((k) => DOW[k] === m[3]) ?? 'daily';
  return { time: `${m[2].padStart(2, '0')}:${m[1].padStart(2, '0')}`, repeat, custom: false };
}

/** The phone's IANA time zone, e.g. "Asia/Riyadh". */
export function phoneTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
