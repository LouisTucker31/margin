/** Local calendar date helpers. Dates are handled as plain YYYY-MM-DD strings to avoid timezone shifts. */

const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(y: number, m: number, d: number): string {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function todayISO(now: Date = new Date()): string {
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parts(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d: d || 1 };
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function daysInMonth(month: string): number {
  const { y, m } = parts(month);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isValidISO(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const { y, m, d } = parts(iso);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(`${y}-${pad(m)}`) && y >= 1900 && y <= 2200;
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parts(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return isoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addMonths(month: string, n: number): string {
  const { y, m } = parts(month);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Inclusive list of months from a to b. */
export function monthsBetween(a: string, b: string): string[] {
  const out: string[] = [];
  if (a > b) return out;
  let cur = a;
  while (cur <= b) {
    out.push(cur);
    cur = addMonths(cur, 1);
  }
  return out;
}

export function diffDays(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

/** Monday = 0 … Sunday = 6 */
export function weekdayMon(iso: string): number {
  const { y, m, d } = parts(iso);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function fmtDate(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${pad(d)}/${pad(m)}/${y}`;
}

export function fmtDateLong(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${DAYS[weekdayMon(iso)]} ${d} ${MONTHS[m - 1]} ${y}`;
}

export function fmtMonth(month: string): string {
  const { y, m } = parts(month);
  return `${MONTHS[m - 1]} ${y}`;
}

export function fmtMonthShort(month: string): string {
  const { y, m } = parts(month);
  return `${MONTHS[m - 1].slice(0, 3)} ${String(y).slice(2)}`;
}

export function fmtMonthName(month: string): string {
  return MONTHS[parts(month).m - 1];
}

export function fmtDateTime(d: Date): string {
  return `${DAYS[(d.getDay() + 6) % 7].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDayMonth(iso: string): string {
  const { m, d } = parts(iso);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

export function fmtDayShort(iso: string): string {
  return `${DAYS[weekdayMon(iso)].slice(0, 3)} ${fmtDayMonth(iso)}`;
}
