/**
 * IndexedDB persistence. The database is the single source of truth for all records.
 * Schema migrations are additive only: existing stores and records are never deleted on upgrade.
 */
import type { AppData, BudgetOverrides, Category, CoveragePeriod, Settings, Transaction } from './types';
import { defaultCategories, defaultSettings, initialCoverage } from './defaults';
import { todayISO } from './dates';

const DB_NAME = 'margin-finance';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = event.oldVersion;
      // Cumulative, non-destructive migrations. Add new `if (oldVersion < N)` blocks for future versions.
      if (oldVersion < 1) {
        const tx = db.createObjectStore('transactions', { keyPath: 'id' });
        tx.createIndex('date', 'date');
        db.createObjectStore('categories', { keyPath: 'id' });
        db.createObjectStore('meta');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked by another open tab.'));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function reqP<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

type StoreName = 'transactions' | 'categories' | 'meta';

/** Run a write transaction across stores; resolves once committed to disk. */
async function write(stores: StoreName[], fn: (s: Record<StoreName, IDBObjectStore>) => void): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(stores, 'readwrite');
  const map = {} as Record<StoreName, IDBObjectStore>;
  stores.forEach((n) => (map[n] = tx.objectStore(n)));
  fn(map);
  await txDone(tx);
}

function mergeSettings(saved: Partial<Settings> | undefined, today: string): Settings {
  const d = defaultSettings(today);
  if (!saved) return d;
  return {
    ...d,
    ...saved,
    budgetHistory: saved.budgetHistory?.length ? saved.budgetHistory : d.budgetHistory,
    waitTiers: saved.waitTiers?.length ? saved.waitTiers : d.waitTiers,
  };
}

export async function loadAll(): Promise<AppData> {
  const db = await openDB();
  const tx = db.transaction(['transactions', 'categories', 'meta'], 'readonly');
  const [transactions, categories, settings, overrides, coverage, initialised] = await Promise.all([
    reqP(tx.objectStore('transactions').getAll() as IDBRequest<Transaction[]>),
    reqP(tx.objectStore('categories').getAll() as IDBRequest<Category[]>),
    reqP(tx.objectStore('meta').get('settings') as IDBRequest<Settings | undefined>),
    reqP(tx.objectStore('meta').get('overrides') as IDBRequest<BudgetOverrides | undefined>),
    reqP(tx.objectStore('meta').get('coverage') as IDBRequest<CoveragePeriod[] | undefined>),
    reqP(tx.objectStore('meta').get('initialised') as IDBRequest<boolean | undefined>),
  ]);

  const today = todayISO();
  if (!initialised) return initialise(today);

  return {
    transactions,
    categories: categories.sort((a, b) => a.order - b.order),
    settings: mergeSettings(settings, today),
    overrides: overrides ?? {},
    coverage: coverage ?? [],
  };
}

async function initialise(today: string): Promise<AppData> {
  const data: AppData = {
    transactions: [],
    categories: defaultCategories(),
    settings: defaultSettings(today),
    overrides: {},
    coverage: initialCoverage(today),
  };
  await write(['categories', 'meta'], (s) => {
    data.categories.forEach((c) => s.categories.put(c));
    s.meta.put(data.settings, 'settings');
    s.meta.put(data.overrides, 'overrides');
    s.meta.put(data.coverage, 'coverage');
    s.meta.put(true, 'initialised');
  });
  return data;
}

export const db = {
  putTransactions: (items: Transaction[]) => write(['transactions'], (s) => items.forEach((t) => s.transactions.put(t))),
  deleteTransaction: (id: string) => write(['transactions'], (s) => s.transactions.delete(id)),
  clearTransactions: () => write(['transactions'], (s) => s.transactions.clear()),
  putCategories: (items: Category[]) => write(['categories'], (s) => items.forEach((c) => s.categories.put(c))),
  deleteCategory: (id: string) => write(['categories'], (s) => s.categories.delete(id)),
  putSettings: (v: Settings) => write(['meta'], (s) => s.meta.put(v, 'settings')),
  putOverrides: (v: BudgetOverrides) => write(['meta'], (s) => s.meta.put(v, 'overrides')),
  putCoverage: (v: CoveragePeriod[]) => write(['meta'], (s) => s.meta.put(v, 'coverage')),
  /** Atomic import: transactions, new categories and coverage are committed together. */
  importBatch: (txns: Transaction[], cats: Category[], coverage: CoveragePeriod[]) =>
    write(['transactions', 'categories', 'meta'], (s) => {
      txns.forEach((t) => s.transactions.put(t));
      cats.forEach((c) => s.categories.put(c));
      s.meta.put(coverage, 'coverage');
    }),
  /** Atomic category change: updated categories and moved transactions are committed together. */
  saveCategoryChange: (txns: Transaction[], cats: Category[]) =>
    write(['transactions', 'categories'], (s) => {
      txns.forEach((t) => s.transactions.put(t));
      cats.forEach((c) => s.categories.put(c));
    }),
  resetAll: async (): Promise<AppData> => {
    await write(['transactions', 'categories', 'meta'], (s) => {
      s.transactions.clear();
      s.categories.clear();
      s.meta.clear();
    });
    return initialise(todayISO());
  },
};

export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* not supported */
  }
}
