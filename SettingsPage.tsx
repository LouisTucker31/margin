import { useEffect, useState } from 'react';
import type { Category, Settings, WaitTier } from './types';
import { useStore } from './store';
import { budgetFor, fmtWait, fmtWorkingTime, validateTiers, workingTime } from './calc';
import { CATEGORY_PALETTE, DEFAULT_WAIT_TIERS, uid } from './defaults';
import { fmtDate, fmtMonth } from './dates';
import { fmt, parsePounds, penceToInput } from './money';
import { Confirm, Field, Icon, Section } from './ui';
import { ImportExport } from './ImportExport';

export function SettingsPage() {
  return (
    <div className="page">
      <IncomeSettings />
      <BudgetSettings />
      <CategorySettings />
      <WaitSettings />
      <ImportExport />
      <DataManagement />
    </div>
  );
}

/* ---------- Reusable committed input ---------- */

function CommitInput({
  label, value, onCommit, validate, prefix, suffix, hint, inputMode = 'decimal',
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  validate: (v: string) => string | null;
  prefix?: string;
  suffix?: string;
  hint?: string;
  inputMode?: 'decimal' | 'numeric';
}) {
  const [draft, setDraft] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    const e = validate(draft);
    setErr(e);
    if (!e && draft !== value) onCommit(draft);
  };
  return (
    <Field label={label} error={err} hint={hint}>
      {(id) => (
        <div className="money-input">
          {prefix && <span aria-hidden="true">{prefix}</span>}
          <input
            id={id}
            inputMode={inputMode}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-invalid={!!err}
          />
          {suffix && <span className="suffix" aria-hidden="true">{suffix}</span>}
        </div>
      )}
    </Field>
  );
}

const num = (min: number, max: number, label: string) => (v: string) => {
  const n = Number(v);
  return v.trim() === '' || !Number.isFinite(n) || n < min || n > max ? `${label} must be between ${min} and ${max}.` : null;
};
const money = (v: string) => (parsePounds(v) === null ? 'Enter an amount such as 1250.00' : null);

/* ---------- Income ---------- */

function IncomeSettings() {
  const { data, updateSettings, notify } = useStore();
  const s = data.settings;
  const save = async (patch: Partial<Settings>) => {
    if (await updateSettings(patch)) notify('Income settings saved');
  };
  const examples = [500, 2500, 10000];
  return (
    <Section title="Income">
      <div className="form-grid">
        <CommitInput label="Annual salary" prefix="£" value={penceToInput(s.annualSalary)} validate={money} onCommit={(v) => save({ annualSalary: parsePounds(v)! })} />
        <CommitInput label="Salary deduction" suffix="%" value={String(s.deductionPct)} validate={num(0, 99, 'Deduction')} onCommit={(v) => save({ deductionPct: Number(v) })} />
        <CommitInput label="Working weeks per year" value={String(s.weeksPerYear)} validate={num(1, 53, 'Weeks')} onCommit={(v) => save({ weeksPerYear: Number(v) })} />
        <CommitInput label="Working days per week" value={String(s.daysPerWeek)} validate={num(1, 7, 'Days')} onCommit={(v) => save({ daysPerWeek: Number(v) })} />
        <CommitInput label="Working hours per day" value={String(s.hoursPerDay)} validate={num(0.5, 24, 'Hours')} onCommit={(v) => save({ hoursPerDay: Number(v) })} />
      </div>
      <p className="note">
        A simplified deduction is used instead of actual tax and pension calculations.{' '}
        {examples.map((p) => (
          <span key={p} className="example">
            {fmt(p)} = {fmtWorkingTime(workingTime(p, s))}
          </span>
        ))}
      </p>
    </Section>
  );
}

/* ---------- Budget ---------- */

function BudgetSettings() {
  const { data, model, setIncome, setDefaultBudget, setOverride, saveCategories, notify } = useStore();
  const s = data.settings;
  const current = model.currentMonth;
  const defaultBudget = budgetFor({ ...model, data: { ...data, overrides: {} } }, current);
  const [ovMonth, setOvMonth] = useState(current);
  const [ovAmount, setOvAmount] = useState('');
  const [ovErr, setOvErr] = useState<string | null>(null);
  const overrides = Object.entries(data.overrides).sort(([a], [b]) => b.localeCompare(a));

  const addOverride = async () => {
    const p = parsePounds(ovAmount);
    if (!/^\d{4}-\d{2}$/.test(ovMonth)) return setOvErr('Choose a month.');
    if (p === null) return setOvErr('Enter a budget amount.');
    setOvErr(null);
    if (await setOverride(ovMonth, p)) {
      notify(`Budget for ${fmtMonth(ovMonth)} set to ${fmt(p)}`);
      setOvAmount('');
    }
  };

  return (
    <Section title="Budget">
      <div className="form-grid">
        <CommitInput
          label="Monthly disposable income"
          prefix="£"
          value={penceToInput(s.monthlyIncome)}
          validate={money}
          onCommit={async (v) => (await setIncome(parsePounds(v)!)) && notify('Disposable income saved')}
        />
        <div className="field">
          <label className="check">
            <input type="checkbox" checked={s.budgetMatchesIncome} onChange={async (e) => { if (await setDefaultBudget(defaultBudget, e.target.checked)) notify('Budget saved'); }} />
            Budget matches disposable income
          </label>
          {s.budgetMatchesIncome ? (
            <p className="field-hint">Default monthly budget: {fmt(s.monthlyIncome)}</p>
          ) : (
            <CommitInput
              label="Default monthly budget"
              prefix="£"
              value={penceToInput(defaultBudget)}
              validate={money}
              onCommit={async (v) => (await setDefaultBudget(parsePounds(v)!, false)) && notify('Default budget saved')}
            />
          )}
        </div>
      </div>
      <p className="note">Changes to the default budget apply from {fmtMonth(current)} onwards. Earlier months keep the budget that applied at the time.</p>

      <h3 className="sub-head">Budgets for individual months</h3>
      <div className="inline-form">
        <Field label="Month">{(id) => <input id={id} type="month" value={ovMonth} onChange={(e) => setOvMonth(e.target.value)} />}</Field>
        <Field label="Budget" error={ovErr}>
          {(id) => (
            <div className="money-input">
              <span aria-hidden="true">£</span>
              <input id={id} inputMode="decimal" value={ovAmount} onChange={(e) => setOvAmount(e.target.value)} placeholder={penceToInput(budgetFor(model, ovMonth || current))} />
            </div>
          )}
        </Field>
        <button type="button" className="btn" onClick={addOverride}>Set budget</button>
      </div>
      {overrides.length > 0 && (
        <ul className="plain-list">
          {overrides.map(([m, p]) => (
            <li key={m}>
              <span>{fmtMonth(m)}</span>
              <strong>{fmt(p)}</strong>
              <button type="button" className="btn btn-small" onClick={async () => (await setOverride(m, null)) && notify(`Custom budget for ${fmtMonth(m)} removed`)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="sub-head">Categories counted in the budget</h3>
      <div className="check-grid">
        {data.categories.filter((c) => !c.archived).map((c) => (
          <label key={c.id} className="check">
            <input type="checkbox" checked={!c.excludeFromBudget} onChange={(e) => saveCategories([{ ...c, excludeFromBudget: !e.target.checked }])} />
            <span className="swatch" style={{ background: c.color }} aria-hidden="true" />
            {c.name}
          </label>
        ))}
      </div>
    </Section>
  );
}

/* ---------- Categories ---------- */

function CategorySettings() {
  const { data, saveCategories, deleteCategory, notify } = useStore();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<Category | null>(null);
  const used = new Set(data.transactions.map((t) => t.categoryId));
  const active = data.categories.filter((c) => !c.archived);
  const archived = data.categories.filter((c) => c.archived);
  const nameTaken = (n: string, except?: string) => data.categories.some((c) => c.id !== except && c.name.trim().toLowerCase() === n.trim().toLowerCase());

  const add = async () => {
    const n = name.trim();
    if (!n) return setErr('Enter a name.');
    if (nameTaken(n)) return setErr('A category with this name already exists.');
    setErr(null);
    const order = Math.max(-1, ...data.categories.map((c) => c.order)) + 1;
    const cat: Category = { id: uid(), name: n, color: CATEGORY_PALETTE[order % CATEGORY_PALETTE.length], archived: false, excludeFromNoSpend: false, excludeFromBudget: false, order };
    if (await saveCategories([cat])) { notify(`${n} added`); setName(''); }
  };

  const row = (c: Category) => (
    <li key={c.id} className={`cat-row${c.archived ? ' is-archived' : ''}`}>
      <input type="color" className="color-input" value={c.color} onChange={(e) => saveCategories([{ ...c, color: e.target.value }])} aria-label={`Colour for ${c.name}`} />
      <RenameInput cat={c} taken={(n) => nameTaken(n, c.id)} onSave={(n) => saveCategories([{ ...c, name: n }])} />
      <div className="cat-toggles">
        <label className="check check-small">
          <input type="checkbox" checked={!c.excludeFromNoSpend} onChange={(e) => saveCategories([{ ...c, excludeFromNoSpend: !e.target.checked }])} />
          No-spend
        </label>
        <label className="check check-small">
          <input type="checkbox" checked={!c.excludeFromBudget} onChange={(e) => saveCategories([{ ...c, excludeFromBudget: !e.target.checked }])} />
          Budget
        </label>
      </div>
      <div className="cat-actions">
        <button type="button" className="btn btn-small" onClick={async () => (await saveCategories([{ ...c, archived: !c.archived }])) && notify(c.archived ? `${c.name} restored` : `${c.name} archived`)}>
          {c.archived ? 'Restore' : 'Archive'}
        </button>
        {!used.has(c.id) && (
          <button type="button" className="icon-btn" onClick={() => setConfirmDel(c)} aria-label={`Delete ${c.name}`}>
            <Icon name="trash" size={18} />
          </button>
        )}
      </div>
    </li>
  );

  return (
    <Section title="Spending categories">
      <p className="note">Ticked categories count towards the no-spend challenge and the budget. Archiving hides a category from new purchases but keeps its history; only unused categories can be deleted.</p>
      <ul className="cat-list">{active.map(row)}</ul>
      <div className="inline-form">
        <Field label="New category" error={err}>
          {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="e.g. Gifts" />}
        </Field>
        <button type="button" className="btn" onClick={add}><Icon name="plus" size={18} /> Add</button>
      </div>
      {archived.length > 0 && (
        <>
          <h3 className="sub-head">Archived</h3>
          <ul className="cat-list">{archived.map(row)}</ul>
        </>
      )}
      {confirmDel && (
        <Confirm
          title="Delete category"
          message={`Delete “${confirmDel.name}”? It has no expenditure records.`}
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDel(null)}
          onConfirm={async () => { if (await deleteCategory(confirmDel.id)) notify(`${confirmDel.name} deleted`); setConfirmDel(null); }}
        />
      )}
    </Section>
  );
}

function RenameInput({ cat, onSave, taken }: { cat: Category; onSave: (n: string) => void; taken: (n: string) => boolean }) {
  const [v, setV] = useState(cat.name);
  const [err, setErr] = useState(false);
  useEffect(() => setV(cat.name), [cat.name]);
  return (
    <input
      className={`cat-name${err ? ' is-invalid' : ''}`}
      value={v}
      aria-label={`Name for ${cat.name}`}
      aria-invalid={err}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      onBlur={() => {
        const n = v.trim();
        if (!n || taken(n)) { setErr(true); setV(cat.name); setTimeout(() => setErr(false), 1500); return; }
        if (n !== cat.name) onSave(n);
      }}
    />
  );
}

/* ---------- Waiting periods ---------- */

interface TierDraft { min: string; amount: string; unit: 'hours' | 'days' }
const toDraft = (t: WaitTier): TierDraft =>
  t.hours > 48 && t.hours % 24 === 0 ? { min: penceToInput(t.minPence), amount: String(t.hours / 24), unit: 'days' } : { min: penceToInput(t.minPence), amount: String(t.hours), unit: 'hours' };

function WaitSettings() {
  const { data, updateSettings, notify } = useStore();
  const [drafts, setDrafts] = useState<TierDraft[]>(() => data.settings.waitTiers.map(toDraft));
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDrafts(data.settings.waitTiers.map(toDraft)), [data.settings.waitTiers]);

  const parse = (): WaitTier[] | string => {
    const out: WaitTier[] = [];
    for (const d of drafts) {
      const min = parsePounds(d.min);
      const amt = Number(d.amount);
      if (min === null) return 'Each threshold needs a valid amount.';
      if (d.amount.trim() === '' || !Number.isFinite(amt) || amt < 0 || !Number.isInteger(amt)) return 'Waiting periods must be whole numbers.';
      out.push({ minPence: min, hours: d.unit === 'days' ? amt * 24 : amt });
    }
    return validateTiers(out) ?? out;
  };

  const save = async () => {
    const r = parse();
    if (typeof r === 'string') return setErr(r);
    setErr(null);
    if (await updateSettings({ waitTiers: r })) notify('Waiting periods saved');
  };
  const upd = (i: number, patch: Partial<TierDraft>) => setDrafts((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const parsed = parse();

  return (
    <Section title="Waiting periods">
      <p className="note">Each tier applies from its threshold up to the next one, so ranges never overlap or leave gaps.</p>
      <div className="tiers" role="table" aria-label="Waiting period tiers">
        <div className="tier tier-head" role="row">
          <span role="columnheader">From</span><span role="columnheader">Up to</span><span role="columnheader">Wait</span><span role="columnheader"><span className="sr-only">Remove</span></span>
        </div>
        {drafts.map((d, i) => {
          const next = drafts[i + 1] ? parsePounds(drafts[i + 1].min) : null;
          return (
            <div className="tier" role="row" key={i}>
              <div className="money-input" role="cell">
                <span aria-hidden="true">£</span>
                <input inputMode="decimal" value={d.min} disabled={i === 0} onChange={(e) => upd(i, { min: e.target.value })} aria-label={`Tier ${i + 1} threshold`} />
              </div>
              <span role="cell" className="tier-upto">{i === drafts.length - 1 ? 'and above' : next !== null && next > 0 ? fmt(next - 1) : '—'}</span>
              <div className="tier-wait" role="cell">
                <input inputMode="numeric" value={d.amount} onChange={(e) => upd(i, { amount: e.target.value })} aria-label={`Tier ${i + 1} waiting period`} />
                <select value={d.unit} onChange={(e) => upd(i, { unit: e.target.value as TierDraft['unit'] })} aria-label={`Tier ${i + 1} unit`}>
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                </select>
              </div>
              <span role="cell">
                {i > 0 && (
                  <button type="button" className="icon-btn" onClick={() => setDrafts((ds) => ds.filter((_, j) => j !== i))} aria-label={`Remove tier ${i + 1}`}>
                    <Icon name="close" size={18} />
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {err && <p className="field-error" role="alert">{err}</p>}
      {typeof parsed !== 'string' && (
        <p className="note">Preview: {parsed.map((t) => `${fmt(t.minPence)}+ ${fmtWait(t.hours).toLowerCase()}`).join(' · ')}</p>
      )}
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={save}>Save waiting periods</button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const last = drafts[drafts.length - 1];
            const lastMin = parsePounds(last?.min ?? '0') ?? 0;
            setDrafts([...drafts, { min: penceToInput(Math.max(lastMin * 2, lastMin + 10000)), amount: '30', unit: 'days' }]);
          }}
        >
          Add tier
        </button>
        <button type="button" className="btn" onClick={async () => { if (await updateSettings({ waitTiers: DEFAULT_WAIT_TIERS.map((t) => ({ ...t })) })) notify('Default waiting periods restored'); }}>
          Restore defaults
        </button>
      </div>
    </Section>
  );
}

/* ---------- Data management ---------- */

function DataManagement() {
  const { data, model, saveStatus, setCoverage, deleteAllTransactions, restoreDefaultSettings, resetAll, notify } = useStore();
  const [confirm, setConfirm] = useState<null | 'settings' | 'expenditure' | 'reset'>(null);
  const appCov = data.coverage.find((c) => c.source === 'app');
  const imported = data.coverage.filter((c) => c.source === 'import').sort((a, b) => a.start.localeCompare(b.start));
  const status = { idle: 'All data is stored on this device.', saving: 'Saving…', saved: 'All changes saved on this device.', error: 'The last change could not be saved.' }[saveStatus];

  return (
    <Section title="Data">
      <dl className="stats">
        <div className="stat"><dt>Saving</dt><dd><span className={`stat-value small-value ${saveStatus === 'error' ? 'tone-bad' : ''}`}>{status}</span></dd></div>
        <div className="stat"><dt>Last CSV export</dt><dd><span className="stat-value small-value">{data.settings.lastExportAt ? fmtDate(data.settings.lastExportAt) : 'Never'}</span></dd></div>
        <div className="stat"><dt>Records</dt><dd><span className="stat-value small-value">{data.transactions.length} purchase{data.transactions.length === 1 ? '' : 's'}</span></dd></div>
      </dl>

      <h3 className="sub-head">Tracked periods</h3>
      <p className="note">No-spend days are only counted on dates with complete records.</p>
      <ul className="plain-list">
        {appCov && (
          <li>
            <span>Recorded in the app from</span>
            <input
              type="date"
              value={appCov.start}
              max={model.today}
              aria-label="Tracking start date"
              onChange={async (e) => {
                const v = e.target.value;
                if (!v || v > model.today) return;
                if (await setCoverage(data.coverage.map((c) => (c.id === appCov.id ? { ...c, start: v } : c)))) notify('Tracking start date updated');
              }}
            />
          </li>
        )}
        {imported.map((c) => (
          <li key={c.id}>
            <span>Imported {fmtDate(c.start)} – {fmtDate(c.end!)}</span>
            <button type="button" className="btn btn-small" onClick={async () => (await setCoverage(data.coverage.filter((x) => x.id !== c.id))) && notify('Tracked period removed')}>
              Remove
            </button>
          </li>
        ))}
      </ul>

      <p className="note">CSV exports contain expenditure records only. They are not a complete backup of your settings.</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => setConfirm('settings')}>Restore default settings</button>
        <button type="button" className="btn btn-danger-outline" onClick={() => setConfirm('expenditure')}>Delete all expenditure</button>
        <button type="button" className="btn btn-danger-outline" onClick={() => setConfirm('reset')}>Reset all app data</button>
      </div>
      <p className="version">Version {__APP_VERSION__} · built {__BUILD_TIME__}</p>

      {confirm === 'settings' && (
        <Confirm
          title="Restore default settings"
          message={`Income, budget and waiting-period settings will return to their defaults. Your expenditure, categories and the budgets recorded for months before ${fmtMonth(model.currentMonth)} are kept.`}
          confirmLabel="Restore"
          onCancel={() => setConfirm(null)}
          onConfirm={async () => { if (await restoreDefaultSettings()) notify('Default settings restored'); setConfirm(null); }}
        />
      )}
      {confirm === 'expenditure' && (
        <Confirm
          title="Delete all expenditure"
          message={`Permanently delete all ${data.transactions.length} purchases? Settings and categories are kept. This cannot be undone.`}
          confirmLabel="Delete everything"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={async () => { if (await deleteAllTransactions()) notify('All expenditure deleted'); setConfirm(null); }}
        />
      )}
      {confirm === 'reset' && (
        <Confirm
          title="Reset all app data"
          message="Delete all expenditure, categories, budgets and settings, and start again. This cannot be undone."
          confirmLabel="Reset app"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={async () => { if (await resetAll()) notify('App data reset'); setConfirm(null); }}
        />
      )}
    </Section>
  );
}

