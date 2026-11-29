import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppData, Category, CoveragePeriod, Settings, Transaction } from './types';
import { db, loadAll, requestPersistence } from './db';
import { buildModel, type Model } from './calc';
import { monthOf, todayISO } from './dates';
import { defaultSettings, uid } from './defaults';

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
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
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
          budgetHistory: s.budgetMatchesIncome ? upsertHistory(s, monthOf(today), pence) : s.budgetHistory,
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
