export const pad = (n: number) => String(n).padStart(2, '0');
export const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());

/** Last n calendar days (oldest → newest), as YYYY-MM-DD in local time. */
export function lastNDays(n: number, from = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(from);
    d.setDate(d.getDate() - i);
    out.push(toDateStr(d));
  }
  return out;
}

/** Consecutive-day streak. If today isn't done yet, the streak counts back from yesterday. */
export function calcStreak(done: Set<string>, from = new Date()): number {
  const d = new Date(from);
  if (!done.has(toDateStr(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (done.has(toDateStr(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export type RemindKey = 'none' | '1h' | 'tonight' | 'tomorrow';

/** Turn a quick reminder choice into a concrete date (null = no reminder). */
export function remindDate(k: RemindKey, from = new Date()): Date | null {
  if (k === 'none') return null;
  const d = new Date(from);
  if (k === '1h') { d.setHours(d.getHours() + 1); return d; }
  if (k === 'tonight') { d.setHours(20, 0, 0, 0); if (d <= from) d.setDate(d.getDate() + 1); return d; }
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d;
}

export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const timeOf = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

type Ev = { starts_at: string; recurrence_rule: string | null };

/** Does this (possibly recurring) event happen on the given YYYY-MM-DD day? */
export function occursOn(ev: Ev, day: string): boolean {
  const start = new Date(ev.starts_at);
  if (day < toDateStr(start)) return false;
  if (!ev.recurrence_rule) return day === toDateStr(start);
  if (ev.recurrence_rule === 'FREQ=DAILY') return true;
  if (ev.recurrence_rule === 'FREQ=WEEKLY') return parseDay(day).getDay() === start.getDay();
  return false;
}

/** The next few event occurrences (today onwards). */
export function upcoming<T extends Ev>(evs: T[], from = new Date(), days = 7, limit = 3): { ev: T; day: string }[] {
  const out: { ev: T; day: string; key: string }[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setDate(d.getDate() + i);
    const day = toDateStr(d);
    for (const ev of evs) {
      if (!occursOn(ev, day)) continue;
      const tm = timeOf(ev.starts_at);
      if (i === 0 && tm < `${pad(from.getHours())}:${pad(from.getMinutes())}`) continue;
      out.push({ ev, day, key: day + tm });
    }
  }
  return out.sort((a, b) => a.key.localeCompare(b.key)).slice(0, limit);
}

export function targetDate(k: 'none' | '1m' | '3m' | '1y', from = new Date()): string | null {
  if (k === 'none') return null;
  const d = new Date(from);
  if (k === '1y') d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + (k === '1m' ? 1 : 3));
  return toDateStr(d);
}
