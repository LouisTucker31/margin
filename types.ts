import type { PaydaySetting } from './payday';

/** All monetary values are integer pence. All dates are local ISO strings (YYYY-MM-DD). Months are YYYY-MM. */

export interface Transaction {
  id: string;
  date: string;
  amount: number;
  categoryId: string;
  createdAt: number;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  archived: boolean;
  excludeFromNoSpend: boolean;
  excludeFromBudget: boolean;
  order: number;
}

/** A waiting-period tier covers purchases from `minPence` up to (but not including) the next tier's `minPence`. */
export interface WaitTier {
  minPence: number;
  hours: number;
}

export interface BudgetHistoryEntry {
  /** First month (YYYY-MM) this default budget applies from. */
  from: string;
  amount: number;
}

export interface Settings {
  annualSalary: number;
  deductionPct: number;
  weeksPerYear: number;
  daysPerWeek: number;
  hoursPerDay: number;
  monthlyIncome: number;
  /** When true the default budget follows monthly disposable income. */
  budgetMatchesIncome: boolean;
  budgetHistory: BudgetHistoryEntry[];
  waitTiers: WaitTier[];
  lastExportAt: string | null;
  payday: PaydaySetting;
}

/** A period confirmed to contain complete expenditure records. `end` null = ongoing. */
export interface CoveragePeriod {
  id: string;
  start: string;
  end: string | null;
  source: 'app' | 'import';
}

export type BudgetOverrides = Record<string, number>;

export interface AppData {
  transactions: Transaction[];
  categories: Category[];
  settings: Settings;
  overrides: BudgetOverrides;
  coverage: CoveragePeriod[];
}
