import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData, Category, CoveragePeriod, Settings, Transaction } from './types';
import { db, loadAll, requestPersistence } from './db';
import { buildModel, type Model } from './calc';
import { monthOf, todayISO } from './dates';
import { CATEGORY_PALETTE, defaultSettings, uid } from './defaults';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export interface Toast { id: number; text: string; kind: 'ok' | 'error' }

interface Store {
  data: AppData;
  model: Model;
  today: string;
  saveStatus: SaveStatus;
  toasts: Toast[];
  notify: (text: string, kind?: 'ok' | 'error') => void;
  addTransaction: (t: Omit<Transaction, 'id' | 'createdAt'>) => Promise<boolean>;
  updateTransaction: (t: Transaction) => Promise<boolean>;
  deleteTransaction: (id: string) => Promise<boolean>;
  deleteAllTransactions: () => Promise<boolean>;
  saveCategories: (cats: Category[]) => Promise<boolean>;
  deleteCategory: (id: string) => Promise<boolean>;
  addCategory: (name: string) => Promise<boolean>;
  renameCategory: (id: string, name: string) => Promise<boolean>;
  removeCategory: (id: string) => Promise<boolean>;
  updateSettings: (patch: Partial<Settings>) => Promise<boolean>;
  setDefaultBudget: (pence: number, matchesIncome: boolean) => Promise<boolean>;
  setIncome: (pence: number) => Promise<boolean>;
  setOverride: (month: string, pence: number | null) => Promise<boolean>;
  setCoverage: (c: CoveragePeriod[]) => Promise<boolean>;
  importBatch: (t: Transaction[], c: Category[], cov: CoveragePeriod[]) => Promise<boolean>;
  restoreDefaultSettings: () => Promise<boolean>;
  resetAll: () => Promise<boolean>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('Store not ready');
  return s;
}

/** First palette colour not used by an active category; generated hues once the palette runs out. */
function nextColour(cats: Category[]): string {
  const used = new Set(cats.filter((c) => !c.archived).map((c) => c.color.toLowerCase()));
  const free = CATEGORY_PALETTE.find((c) => !used.has(c.toLowerCase()));
  if (free) return free;
  const hue = Math.round((cats.length * 137.508) % 360);
  return `hsl(${hue} 55% 45%)`;
}

function upsertHistory(s: Settings, month: string, amount: number): Settings['budgetHistory'] {
  const rest = s.budgetHistory.filter((h) => h.from !== month);
  return [...rest, { from: month, amount }].sort((a, b) => a.from.localeCompare(b.from));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [today, setToday] = useState(todayISO());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dataRef = useRef<AppData | null>(null);
  dataRef.current = data;

  useEffect(() => {
    loadAll()
      .then(setData)
      .catch((e) => setLoadError(String(e?.message ?? e)));
    requestPersistence();
  }, []);

  // Keep "today" correct across midnight and when the app returns from the background.
  useEffect(() => {
    const tick = () => setToday((prev) => (prev === todayISO() ? prev : todayISO()));
    const id = window.setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const notify = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts([{ id, text, kind }]); // one quiet message at a time
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 2600);
  }, []);

  /** Persist first, then update state, so the UI never shows data that failed to save. */
  const run = useCallback(
    async (persist: () => Promise<void>, next: (d: AppData) => AppData): Promise<boolean> => {
      setSaveStatus('saving');
      try {
        await persist();
        setData((d) => (d ? next(d) : d));
        setSaveStatus('saved');
        return true;
      } catch (e) {
        console.error(e);
        setSaveStatus('error');
        notify('Could not save your change. Please try again.', 'error');
        return false;
      }
    },
    [notify],
  );

  const store = useMemo<Store | null>(() => {
    if (!data) return null;
    const model = buildModel(data, today);
    const settings = () => dataRef.current!.settings;
    return {
      data,
      model,
      today,
      saveStatus,
      toasts,
      notify,
      addTransaction: (t) => {
        const tx: Transaction = { ...t, id: uid(), createdAt: Date.now() };
        return run(() => db.putTransactions([tx]), (d) => ({ ...d, transactions: [...d.transactions, tx] }));
      },
      updateTransaction: (tx) =>
        run(() => db.putTransactions([tx]), (d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === tx.id ? tx : x)) })),
      deleteTransaction: (id) =>
        run(() => db.deleteTransaction(id), (d) => ({ ...d, transactions: d.transactions.filter((x) => x.id !== id) })),
      deleteAllTransactions: () => run(() => db.clearTransactions(), (d) => ({ ...d, transactions: [] })),
      saveCategories: (cats) =>
        run(
          () => db.putCategories(cats),
          (d) => {
            const map = new Map(d.categories.map((c) => [c.id, c]));
            cats.forEach((c) => map.set(c.id, c));
            return { ...d, categories: [...map.values()].sort((a, b) => a.order - b.order) };
          },
        ),
      deleteCategory: (id) => {
        if (dataRef.current!.transactions.some((t) => t.categoryId === id)) {
          notify('This category has expenditure records. Archive it instead.', 'error');
          return Promise.resolve(false);
        }
        return run(() => db.deleteCategory(id), (d) => ({ ...d, categories: d.categories.filter((c) => c.id !== id) }));
      },
      addCategory: (name) => {
        const cats = dataRef.current!.categories;
        const cat: Category = {
          id: uid(), name, color: nextColour(cats), archived: false, excludeFromNoSpend: false, excludeFromBudget: false,
          order: Math.min(0, ...cats.map((c) => c.order)) - 1, // new categories appear first
        };
        return run(() => db.putCategories([cat]), (d) => ({ ...d, categories: [cat, ...d.categories] }));
      },
      // Renaming only affects the current month onwards. If the category has purchases in earlier
      // months, those stay under the old name: a new category takes over and the old one is retired.
      renameCategory: (id, name) => {
        const d0 = dataRef.current!;
        const old = d0.categories.find((c) => c.id === id);
        if (!old) return Promise.resolve(false);
        const monthStart = `${monthOf(today)}-01`;
        const hasPast = d0.transactions.some((t) => t.categoryId === id && t.date < monthStart);
        if (!hasPast) {
          const upd = { ...old, name };
          return run(() => db.putCategories([upd]), (d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? upd : c)) }));
        }
        const fresh: Category = { ...old, id: uid(), name, color: nextColour(d0.categories.filter((c) => c.id !== id)) };
        const retired: Category = { ...old, archived: true };
        const moved = d0.transactions.filter((t) => t.categoryId === id && t.date >= monthStart).map((t) => ({ ...t, categoryId: fresh.id }));
        const movedIds = new Map(moved.map((t) => [t.id, t]));
        return run(
          () => db.saveCategoryChange(moved, [retired, fresh]),
          (d) => ({
            ...d,
            categories: d.categories.flatMap((c) => (c.id === id ? [fresh, retired] : [c])),
            transactions: d.transactions.map((t) => movedIds.get(t.id) ?? t),
          }),
        );
      },
      // Unused categories are deleted. Categories with purchases are retired so their history is kept.
      removeCategory: (id) => {
        const d0 = dataRef.current!;
        const old = d0.categories.find((c) => c.id === id);
        if (!old) return Promise.resolve(false);
        if (!d0.transactions.some((t) => t.categoryId === id))
          return run(() => db.deleteCategory(id), (d) => ({ ...d, categories: d.categories.filter((c) => c.id !== id) }));
        const retired = { ...old, archived: true };
        return run(() => db.putCategories([retired]), (d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? retired : c)) }));
      },
      updateSettings: (patch) => {
        const next = { ...settings(), ...patch };
        return run(() => db.putSettings(next), (d) => ({ ...d, settings: next }));
      },
      // Default budget changes apply from the current month onwards; earlier months keep their recorded budget.
      setDefaultBudget: (pence, matchesIncome) => {
        const s = settings();
        const next: Settings = {
          ...s,
          budgetMatchesIncome: matchesIncome,
          budgetHistory: upsertHistory(s, monthOf(today), matchesIncome ? s.monthlyIncome : pence),
        };
        return run(() => db.putSettings(next), (d) => ({ ...d, settings: next }));
      },
      setIncome: (pence) => {
        const s = settings();
        const next: Settings = {
          ...s,
          monthlyIncome: pence,
          budgetMatchesIncome: true,
          budgetHistory: upsertHistory(s, monthOf(today), pence), // the monthly budget is the disposable income
        };
        return run(() => db.putSettings(next), (d) => ({ ...d, settings: next }));
      },
      setOverride: (month, pence) => {
        const o = { ...dataRef.current!.overrides };
        if (pence === null) delete o[month];
        else o[month] = pence;
        return run(() => db.putOverrides(o), (d) => ({ ...d, overrides: o }));
      },
      setCoverage: (c) => run(() => db.putCoverage(c), (d) => ({ ...d, coverage: c })),
      importBatch: (txns, cats, cov) =>
        run(
          () => db.importBatch(txns, cats, cov),
          (d) => ({
            ...d,
            transactions: [...d.transactions, ...txns],
            categories: [...d.categories, ...cats].sort((a, b) => a.order - b.order),
            coverage: cov,
          }),
        ),
      // Restores income, budget and waiting-period settings. Expenditure, categories and earlier months' budgets are kept.
      restoreDefaultSettings: () => {
        const s = settings();
        const d0 = defaultSettings(today);
        const next: Settings = {
          ...d0,
          lastExportAt: s.lastExportAt,
          budgetHistory: upsertHistory(s, monthOf(today), d0.monthlyIncome),
        };
        return run(() => db.putSettings(next), (d) => ({ ...d, settings: next }));
      },
      resetAll: async () => {
        setSaveStatus('saving');
        try {
          const fresh = await db.resetAll();
          setData(fresh);
          setSaveStatus('saved');
          return true;
        } catch (e) {
          console.error(e);
          setSaveStatus('error');
          notify('Could not reset app data.', 'error');
          return false;
        }
      },
    };
  }, [data, today, saveStatus, toasts, notify, run]);

  if (loadError)
    return (
      <div className="boot">
        <p>Your data could not be opened.</p>
        <p className="muted">{loadError}</p>
        <p className="muted">Private browsing modes may block local storage.</p>
      </div>
    );
  if (!store) return <div className="boot" aria-busy="true" />;
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
