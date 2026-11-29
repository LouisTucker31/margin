import type { Category, CoveragePeriod, Settings, WaitTier } from './types';
import { monthOf } from './dates';

export const DEFAULT_WAIT_TIERS: WaitTier[] = [
  { minPence: 0, hours: 0 },
  { minPence: 2500, hours: 24 },
  { minPence: 5000, hours: 48 },
  { minPence: 10000, hours: 72 },
  { minPence: 25000, hours: 168 },
  { minPence: 50000, hours: 336 },
];

/** Muted, distinguishable palette for data visualisation. */
export const CATEGORY_PALETTE = [
  '#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2',
  '#ec4647', '#0f5e9c', '#8c5a2b', '#a3195b', '#0e7c86', '#b08900', '#8a8f98',
];

const DEFAULT_CATEGORY_NAMES = [
  'Groceries', 'Coffee', 'Eating Out', 'Takeaways', 'Fuel', 'Transport', 'Shopping',
  'Clothing', 'Health & Fitness', 'Entertainment', 'House & DIY', 'Subscriptions', 'Holidays & Travel', 'Other',
];

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultCategories(): Category[] {
  return DEFAULT_CATEGORY_NAMES.map((name, i) => ({
    id: uid(),
    name,
    color: CATEGORY_PALETTE[i % CATEGORY_PALETTE.length],
    archived: false,
    excludeFromNoSpend: false,
    excludeFromBudget: false,
    order: i,
  }));
}

export const DEFAULT_MONTHLY_INCOME = 50000; // £500.00 – editable in Settings

export function defaultSettings(today: string): Settings {
  return {
    annualSalary: 5000000,
    deductionPct: 20,
    weeksPerYear: 52,
    daysPerWeek: 5,
    hoursPerDay: 7.5,
    monthlyIncome: DEFAULT_MONTHLY_INCOME,
    budgetMatchesIncome: true,
    budgetHistory: [{ from: monthOf(today), amount: DEFAULT_MONTHLY_INCOME }],
    waitTiers: DEFAULT_WAIT_TIERS.map((t) => ({ ...t })),
    lastExportAt: null,
  };
}

export function initialCoverage(today: string): CoveragePeriod[] {
  return [{ id: uid(), start: today, end: null, source: 'app' }];
}
