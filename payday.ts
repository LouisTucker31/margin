/** Payday rules and pay periods. Working days exclude weekends and England & Wales bank holidays. */
import { addDays, addMonths, daysInMonth, isoDate, monthOf, parts, weekdayMon } from './dates';

export type PaydayKind = 'none' | 'last-working' | 'last-day' | 'last-friday' | 'date';

export interface PaydaySetting {
  kind: PaydayKind;
  /** Day of the month, used when kind is 'date'. */
  day: number;
}

export const DEFAULT_PAYDAY: PaydaySetting = { kind: 'none', day: 25 };

export const PAYDAY_OPTIONS: { value: PaydayKind; label: string }[] = [
  { value: 'last-working', label: 'Last working day of the month' },
  { value: 'last-day', label: 'Last day of the month' },
  { value: 'last-friday', label: 'Last Friday of the month' },
  { value: 'date', label: 'Specific date' },
];

/* ---------- Bank holidays (England & Wales) ---------- */

function easterSunday(y: number): string {
  // Anonymous Gregorian algorithm
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return isoDate(y, month, day);
}

const firstMonday = (y: number, m: number) => {
  let d = isoDate(y, m, 1);
  while (weekdayMon(d) !== 0) d = addDays(d, 1);
  return d;
};
const lastMonday = (y: number, m: number) => {
  let d = isoDate(y, m, daysInMonth(`${y}-${String(m).padStart(2, '0')}`));
  while (weekdayMon(d) !== 0) d = addDays(d, -1);
  return d;
};

const holidayCache = new Map<number, Set<string>>();

export function bankHolidays(y: number): Set<string> {
  const cached = holidayCache.get(y);
  if (cached) return cached;
  const set = new Set<string>();
  // New Year's Day (moves to Monday if on a weekend)
  let ny = isoDate(y, 1, 1);
  while (weekdayMon(ny) >= 5) ny = addDays(ny, 1);
  set.add(ny);
  const easter = easterSunday(y);
  set.add(addDays(easter, -2)); // Good Friday
  set.add(addDays(easter, 1)); // Easter Monday
  set.add(firstMonday(y, 5)); // Early May
  set.add(lastMonday(y, 5)); // Spring
  set.add(lastMonday(y, 8)); // Summer
  // Christmas and Boxing Day with substitute days
  const xmas = isoDate(y, 12, 25);
  const wd = weekdayMon(xmas);
  if (wd === 5) { set.add(isoDate(y, 12, 27)); set.add(isoDate(y, 12, 28)); } // Sat
  else if (wd === 6) { set.add(isoDate(y, 12, 26)); set.add(isoDate(y, 12, 27)); } // Sun
  else if (wd === 4) { set.add(xmas); set.add(isoDate(y, 12, 28)); } // Fri: Boxing Day moves to Mon
  else { set.add(xmas); set.add(isoDate(y, 12, 26)); }
  holidayCache.set(y, set);
  return set;
}

export function isWorkingDay(iso: string): boolean {
  return weekdayMon(iso) < 5 && !bankHolidays(parts(iso).y).has(iso);
}

function previousWorkingDay(iso: string): string {
  let d = iso;
  while (!isWorkingDay(d)) d = addDays(d, -1);
  return d;
}

/* ---------- Paydays and periods ---------- */

/** The payday that falls in a given month, or null when no payday is set. */
export function paydayIn(month: string, p: PaydaySetting): string | null {
  const dim = daysInMonth(month);
  const { y, m } = parts(month);
  const last = isoDate(y, m, dim);
  switch (p.kind) {
    case 'last-day':
      return last;
    case 'last-working':
      return previousWorkingDay(last);
    case 'last-friday': {
      let d = last;
      while (weekdayMon(d) !== 4) d = addDays(d, -1);
      return previousWorkingDay(d);
    }
    case 'date':
      return previousWorkingDay(isoDate(y, m, Math.min(Math.max(1, p.day), dim)));
    default:
      return null;
  }
}

export interface Period {
  start: string;
  end: string;
}

/** The pay period containing `date`: from a payday up to the day before the next payday. */
export function payPeriod(date: string, p: PaydaySetting): Period | null {
  const month = monthOf(date);
  const thisPay = paydayIn(month, p);
  if (!thisPay) return null;
  if (date >= thisPay) return { start: thisPay, end: addDays(paydayIn(addMonths(month, 1), p)!, -1) };
  return { start: paydayIn(addMonths(month, -1), p)!, end: addDays(thisPay, -1) };
}

export function nextPayday(today: string, p: PaydaySetting): string | null {
  const month = monthOf(today);
  const thisPay = paydayIn(month, p);
  if (!thisPay) return null;
  return thisPay > today ? thisPay : paydayIn(addMonths(month, 1), p);
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
