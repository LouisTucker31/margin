/**
 * All statistics are derived from the stored records. Nothing here is persisted.
 */
import type { AppData, Category, Settings, Transaction, WaitTier } from './types';
import { addDays, addMonths, daysInMonth, diffDays, fmtDayMonth, fmtMonth, isoDate, monthOf, monthsBetween, parts } from './dates';
import { payPeriod } from './payday';

export interface Model {
  data: AppData;
  today: string;
  currentMonth: string;
  catById: Map<string, Category>;
  byDate: Map<string, Transaction[]>;
  byMonth: Map<string, Transaction[]>;
}

export function buildModel(data: AppData, today: string): Model {
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const byDate = new Map<string, Transaction[]>();
  const byMonth = new Map<string, Transaction[]>();
  for (const t of data.transactions) {
    (byDate.get(t.date) ?? byDate.set(t.date, []).get(t.date)!).push(t);
    const m = monthOf(t.date);
    (byMonth.get(m) ?? byMonth.set(m, []).get(m)!).push(t);
  }
  for (const list of byDate.values()) list.sort((a, b) => a.createdAt - b.createdAt);
  return { data, today, currentMonth: monthOf(today), catById, byDate, byMonth };
}

/* ---------------- Game 1: money vs time ---------------- */

/** Daily earnings in pence, rounded to the nearest pound. Internal only. */
export function dailyEarnings(s: Settings): number {
  if (s.weeksPerYear <= 0 || s.daysPerWeek <= 0) return 0;
  const net = s.annualSalary * (1 - s.deductionPct / 100);
  return Math.round(net / s.weeksPerYear / s.daysPerWeek / 100) * 100;
}

export interface WorkingTime {
  days: number;
  hours: number;
  minutes: number;
  totalMinutes: number;
}

export function workingTime(pence: number, s: Settings): WorkingTime | null {
  const daily = dailyEarnings(s);
  if (daily <= 0 || s.hoursPerDay <= 0 || pence <= 0) return null;
  const hourly = daily / s.hoursPerDay;
  const totalMinutes = Math.round((pence / hourly) * 60);
  const minutesPerDay = Math.round(s.hoursPerDay * 60);
  const days = Math.floor(totalMinutes / minutesPerDay);
  const rest = totalMinutes - days * minutesPerDay;
  return { days, hours: Math.floor(rest / 60), minutes: rest % 60, totalMinutes };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** One short value: working days to one decimal place, or hours/minutes when under a day. */
export function fmtWorkingTime(wt: WorkingTime | null, s: Settings): string {
  if (!wt) return '—';
  const perDay = Math.round(s.hoursPerDay * 60);
  if (perDay > 0 && wt.totalMinutes >= perDay) {
    const days = Math.round((wt.totalMinutes / perDay) * 10) / 10;
    return `${days % 1 === 0 ? days.toFixed(0) : days.toFixed(1)} working day${days === 1 ? '' : 's'}`;
  }
  if (wt.totalMinutes >= 60) {
    const h = Math.round((wt.totalMinutes / 60) * 10) / 10;
    return `${h % 1 === 0 ? h.toFixed(0) : h.toFixed(1)} hour${h === 1 ? '' : 's'}`;
  }
  if (wt.totalMinutes === 0) return 'Under a minute';
  return plural(wt.totalMinutes, 'minute');
}

/* ---------------- Game 2: waiting period ---------------- */

export function waitHours(pence: number, tiers: WaitTier[]): number {
  let hours = 0;
  for (const t of [...tiers].sort((a, b) => a.minPence - b.minPence)) if (pence >= t.minPence) hours = t.hours;
  return hours;
}

export function fmtWait(hours: number): string {
  if (hours <= 0) return 'No wait';
  if (hours % 24 !== 0) return plural(hours, 'hour');
  return plural(hours / 24, 'day');
}

/** Validate tiers: first tier starts at £0, thresholds strictly ascending, durations non-negative. */
export function validateTiers(tiers: WaitTier[]): string | null {
  if (!tiers.length) return 'At least one tier is required.';
  if (tiers[0].minPence !== 0) return 'The first tier must start at £0.00.';
  for (let i = 1; i < tiers.length; i++) {
    if (tiers[i].minPence <= tiers[i - 1].minPence) return 'Each threshold must be higher than the one before it.';
  }
  if (tiers.some((t) => !Number.isFinite(t.hours) || t.hours < 0)) return 'Waiting periods cannot be negative.';
  return null;
}

/* ---------------- Category qualification ---------------- */

export const countsForNoSpend = (m: Model, categoryId: string) => !m.catById.get(categoryId)?.excludeFromNoSpend;
export const countsForBudget = (m: Model, categoryId: string) => !m.catById.get(categoryId)?.excludeFromBudget;

/* ---------------- Coverage & day states ---------------- */

export function isCovered(m: Model, date: string): boolean {
  return m.data.coverage.some((c) => date >= c.start && (c.end === null || date <= c.end));
}

export function dayTotals(m: Model, date: string) {
  const list = m.byDate.get(date) ?? [];
  let all = 0, noSpend = 0, budget = 0;
  for (const t of list) {
    all += t.amount;
    if (countsForNoSpend(m, t.categoryId)) noSpend += t.amount;
    if (countsForBudget(m, t.categoryId)) budget += t.amount;
  }
  return { list, all, noSpend, budget };
}

export type DayState = 'spend' | 'nospend' | 'neutral';

export function dayState(m: Model, date: string): DayState {
  if (dayTotals(m, date).noSpend > 0) return 'spend';
  if (date < m.today && isCovered(m, date)) return 'nospend';
  return 'neutral';
}

/* ---------------- Game 3: no-spend challenge ---------------- */

export interface MonthNoSpend {
  month: string;
  noSpend: number;
  tracked: number;
  spendDays: number;
}

/** Count no-spend days for a month, optionally only up to (and including) day-of-month `uptoDay`. */
export function monthNoSpend(m: Model, month: string, uptoDay?: number): MonthNoSpend {
  const dim = daysInMonth(month);
  const last = Math.min(dim, uptoDay ?? dim);
  const { y, m: mm } = parts(month);
  let noSpend = 0, tracked = 0, spendDays = 0;
  for (let d = 1; d <= last; d++) {
    const date = isoDate(y, mm, d);
    const spent = dayTotals(m, date).noSpend > 0;
    if (spent) spendDays++;
    if (date < m.today && isCovered(m, date)) {
      tracked++;
      if (!spent) noSpend++;
    }
  }
  return { month, noSpend, tracked, spendDays };
}

export function earliestMonth(m: Model): string {
  let earliest = m.currentMonth;
  for (const t of m.data.transactions) if (monthOf(t.date) < earliest) earliest = monthOf(t.date);
  for (const c of m.data.coverage) if (monthOf(c.start) < earliest) earliest = monthOf(c.start);
  return earliest;
}

export function noSpendStats(m: Model) {
  const cur = m.currentMonth;
  const prev = addMonths(cur, -1);
  const day = parts(m.today).d;
  const dim = daysInMonth(cur);
  const history = monthsBetween(earliestMonth(m), cur).map((mo) => monthNoSpend(m, mo));
  const past = history.filter((h) => h.month < cur && h.tracked > 0);
  const thisMonth = history[history.length - 1];
  const lastMonth = history.find((h) => h.month === prev) ?? monthNoSpend(m, prev);

  let pb: MonthNoSpend | null = null;
  for (const h of past) if (!pb || h.noSpend > pb.noSpend) pb = h;
  const average = past.length ? past.reduce((s, h) => s + h.noSpend, 0) / past.length : null;

  // Days that could still become no-spend days: today (if nothing qualifying spent yet) and every later day.
  const todaySpent = dayTotals(m, m.today).noSpend > 0;
  const possibleRemaining = dim - day + (todaySpent ? 0 : 1);
  const needed = pb ? Math.max(0, pb.noSpend + 1 - thisMonth.noSpend) : null;

  // Equivalent point last month: completed days 1..(day-1).
  const completedDays = day - 1;
  const prevSamePoint = monthNoSpend(m, prev, Math.min(completedDays, daysInMonth(prev)));
  const pctCompleted = thisMonth.tracked > 0 ? (thisMonth.noSpend / thisMonth.tracked) * 100 : null;

  return {
    thisMonth,
    lastMonth,
    pb,
    average,
    needed,
    possibleRemaining,
    achievable: needed === null ? null : needed <= possibleRemaining,
    pctCompleted,
    samePoint: {
      days: completedDays,
      current: thisMonth.noSpend,
      previous: prevSamePoint.tracked > 0 ? prevSamePoint.noSpend : null,
    },
    history,
  };
}

/* ---------------- Game 4: beat the budget ---------------- */

export function budgetFor(m: Model, month: string): number {
  const o = m.data.overrides[month];
  if (o !== undefined) return o;
  const hist = [...m.data.settings.budgetHistory].sort((a, b) => a.from.localeCompare(b.from));
  if (!hist.length) return 0;
  let applicable = hist[0].amount;
  for (const h of hist) if (h.from <= month) applicable = h.amount;
  return applicable;
}

/** Sum spending within a month (optionally up to a day-of-month) using a category filter. */
export function monthSpend(m: Model, month: string, uptoDay?: number, filter?: (catId: string) => boolean): number {
  let total = 0;
  for (const t of m.byMonth.get(month) ?? []) {
    if (uptoDay !== undefined && parts(t.date).d > uptoDay) continue;
    if (filter && !filter(t.categoryId)) continue;
    total += t.amount;
  }
  return total;
}

/** Budget statistics for any date range (a calendar month or a pay period). */
export function periodStats(m: Model, start: string, end: string, budget: number, label: string) {
  const dim = diffDays(start, end) + 1;
  const isCurrent = start <= m.today && m.today <= end;
  const isPast = end < m.today;
  let spent = 0, spentAll = 0;
  for (const t of m.data.transactions) {
    if (t.date < start || t.date > end) continue;
    spentAll += t.amount;
    if (countsForBudget(m, t.categoryId)) spent += t.amount;
  }
  const remaining = budget - spent;
  const elapsed = isPast ? dim : isCurrent ? diffDays(start, m.today) + 1 : 0;
  const daysAfterToday = isCurrent ? dim - elapsed : isPast ? 0 : dim;
  const expected = Math.round((budget * elapsed) / dim);
  return {
    label,
    start,
    end,
    budget,
    dim,
    isCurrent,
    isPast,
    spent,
    spentAll,
    excludedSpend: spentAll - spent,
    spentToday: isCurrent ? dayTotals(m, m.today).budget : 0,
    remaining,
    overspent: remaining < 0,
    originalDaily: budget / dim,
    remainingDaily: daysAfterToday > 0 ? remaining / daysAfterToday : null,
    avgDaily: elapsed > 0 ? spent / elapsed : null,
    elapsed,
    daysAfterToday,
    monthElapsedPct: (elapsed / dim) * 100,
    budgetSpentPct: budget > 0 ? (spent / budget) * 100 : spent > 0 ? null : 0,
    expected,
    variance: expected - spent,
  };
}

/** Calendar-month budget statistics (used by the Spending Log). */
export function budgetStats(m: Model, month: string = m.currentMonth) {
  return periodStats(m, `${month}-01`, `${month}-${String(daysInMonth(month)).padStart(2, '0')}`, budgetFor(m, month), fmtMonth(month));
}

/** The budget period shown on Home: the current pay period when a payday is set, otherwise the calendar month. */
export function currentBudgetStats(m: Model) {
  const period = payPeriod(m.today, m.data.settings.payday);
  if (!period) return { ...budgetStats(m), payPeriod: false };
  const label = `${fmtDayMonth(period.start)} – ${fmtDayMonth(period.end)}`;
  return { ...periodStats(m, period.start, period.end, budgetFor(m, monthOf(period.start)), label), payPeriod: true };
}
export type BudgetStats = ReturnType<typeof periodStats>;

/* ---------------- Comparisons ---------------- */

/** For the current (incomplete) month compare equal periods; completed months compare in full. */
export function comparisonDay(m: Model, month: string): number | undefined {
  return month === m.currentMonth ? parts(m.today).d : undefined;
}

export function categoryBreakdown(m: Model, month: string) {
  const upto = comparisonDay(m, month);
  const prev = addMonths(month, -1);
  const total = monthSpend(m, month);
  const rows = m.data.categories
    .map((c) => {
      const amount = monthSpend(m, month, undefined, (id) => id === c.id);
      const cmpNow = monthSpend(m, month, upto, (id) => id === c.id);
      const cmpPrev = monthSpend(m, prev, upto, (id) => id === c.id);
      return {
        category: c,
        amount,
        share: total > 0 ? (amount / total) * 100 : 0,
        diff: cmpNow - cmpPrev,
        diffPct: cmpPrev > 0 ? ((cmpNow - cmpPrev) / cmpPrev) * 100 : null,
        prevAmount: cmpPrev,
        cmpAmount: cmpNow,
      };
    })
    .filter((r) => !r.category.archived || r.amount > 0 || r.prevAmount > 0)
    .sort((a, b) => b.amount - a.amount || a.category.order - b.category.order);
  return { total, rows, partial: upto !== undefined };
}

/* ---------------- Chart series ---------------- */

export type Range = 3 | 6 | 12 | 'all';

export function rangeMonths(m: Model, range: Range): string[] {
  const end = m.currentMonth;
  if (range === 'all') {
    const months = monthsBetween(earliestMonth(m), end);
    return months.length >= 2 ? months : monthsBetween(addMonths(end, -1), end);
  }
  return monthsBetween(addMonths(end, -(range - 1)), end);
}

export function hasTracking(m: Model, month: string): boolean {
  const start = `${month}-01`;
  const end = addDays(addMonths(month, 1) + '-01', -1);
  return m.data.coverage.some((c) => c.start <= end && (c.end === null || c.end >= start));
}
