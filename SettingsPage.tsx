import { useEffect, useState } from 'react';
import type { Category, Settings } from './types';
import { useStore } from './store';
import { parsePounds, penceToInput } from './money';
import { Confirm, Field, Icon, Section } from './ui';
import { ImportExport } from './ImportExport';

export function SettingsPage() {
  return (
    <div className="page">
      <IncomeSettings />
      <BudgetSettings />
      <CategorySettings />
      <ImportExport />
      <ResetApp />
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

// Blank is allowed everywhere and means "not set" (stored as 0).
const num = (min: number, max: number, label: string) => (v: string) => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return !Number.isFinite(n) || n < min || n > max ? `${label} must be between ${min} and ${max}.` : null;
};
const money = (v: string) => (v.trim() === '' || parsePounds(v) !== null ? null : 'Enter an amount such as 1250.00');
const toNum = (v: string) => (v.trim() === '' ? 0 : Number(v));
const toPence = (v: string) => (v.trim() === '' ? 0 : parsePounds(v)!);
const showNum = (n: number) => (n ? String(n) : '');
const showPence = (p: number) => (p ? penceToInput(p) : '');

/* ---------- Income ---------- */

function IncomeSettings() {
  const { data, updateSettings, notify } = useStore();
  const s = data.settings;
  const save = async (patch: Partial<Settings>) => {
    if (await updateSettings(patch)) notify('Income settings saved');
  };
  return (
    <Section title="Income">
      <div className="form-grid">
        <CommitInput label="Annual salary" prefix="£" value={showPence(s.annualSalary)} validate={money} onCommit={(v) => save({ annualSalary: toPence(v) })} />
        <CommitInput label="Salary deduction" suffix="%" value={showNum(s.deductionPct)} validate={num(0, 99, 'Deduction')} onCommit={(v) => save({ deductionPct: toNum(v) })} />
        <CommitInput label="Working weeks per year" value={showNum(s.weeksPerYear)} validate={num(1, 53, 'Weeks')} onCommit={(v) => save({ weeksPerYear: toNum(v) })} />
        <CommitInput label="Working days per week" value={showNum(s.daysPerWeek)} validate={num(1, 7, 'Days')} onCommit={(v) => save({ daysPerWeek: toNum(v) })} />
        <CommitInput label="Working hours per day" value={showNum(s.hoursPerDay)} validate={num(0.5, 24, 'Hours')} onCommit={(v) => save({ hoursPerDay: toNum(v) })} />
      </div>
    </Section>
  );
}

/* ---------- Budget ---------- */

function BudgetSettings() {
  const { data, setIncome, notify } = useStore();
  return (
    <Section title="Budget">
      <div className="form-grid">
        <CommitInput
          label="Monthly disposable income"
          prefix="£"
          value={showPence(data.settings.monthlyIncome)}
          validate={money}
          hint="Used as your monthly budget."
          onCommit={async (v) => (await setIncome(toPence(v))) && notify('Disposable income saved')}
        />
      </div>
    </Section>
  );
}

/* ---------- Categories ---------- */

function CategorySettings() {
  const { data, addCategory, renameCategory, removeCategory, notify } = useStore();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<Category | null>(null);
  const active = data.categories.filter((c) => !c.archived);
  const nameTaken = (n: string, except?: string) =>
    active.some((c) => c.id !== except && c.name.trim().toLowerCase() === n.trim().toLowerCase());

  const add = async () => {
    const n = name.trim();
    if (!n) return setErr('Enter a name.');
    if (nameTaken(n)) return setErr('A category with this name already exists.');
    setErr(null);
    if (await addCategory(n)) { notify(`${n} added`); setName(''); }
  };

  return (
    <Section title="Spending categories">
      <div className="inline-form">
        <Field label="New category" error={err}>
          {(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()}  />}
        </Field>
        <button type="button" className="btn" onClick={add}><Icon name="plus" size={18} /> Add</button>
      </div>
      {active.length === 0 && <p className="empty">No categories yet. Add one to start logging purchases.</p>}
      <ul className="cat-list">
        {active.map((c) => (
          <li key={c.id} className="cat-row">
            <span className="cat-colour" style={{ background: c.color }} aria-hidden="true" />
            <RenameInput
              cat={c}
              taken={(n) => nameTaken(n, c.id)}
              onSave={async (n) => { if (await renameCategory(c.id, n)) notify(`Renamed to ${n}`); }}
            />
            <button type="button" className="icon-btn" onClick={() => setConfirmDel(c)} aria-label={`Delete ${c.name}`}>
              <Icon name="trash" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {confirmDel && (
        <Confirm
          title="Delete category"
          message={
            data.transactions.some((t) => t.categoryId === confirmDel.id)
              ? `Are you sure you want to delete “${confirmDel.name}”? It will no longer be available for new purchases. Purchases already recorded in this category are kept.`
              : `Are you sure you want to delete “${confirmDel.name}”?`
          }
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDel(null)}
          onConfirm={async () => { if (await removeCategory(confirmDel.id)) notify(`${confirmDel.name} deleted`); setConfirmDel(null); }}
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
      aria-label={`Rename ${cat.name}`}
      aria-invalid={err}
      enterKeyHint="done"
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') { setV(cat.name); (e.target as HTMLInputElement).blur(); }
      }}
      onBlur={() => {
        const n = v.trim();
        if (!n || taken(n)) { setErr(true); setV(cat.name); setTimeout(() => setErr(false), 1500); return; }
        if (n !== cat.name) onSave(n);
      }}
    />
  );
}

/* ---------- Reset ---------- */

function ResetApp() {
  const { resetAll, notify } = useStore();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="reset-row">
      <button type="button" className="btn btn-danger-outline btn-block" onClick={() => setConfirm(true)}>Reset app</button>
      {confirm && (
        <Confirm
          title="Reset app"
          message="Are you sure? This deletes all expenditure, categories and settings on this device and starts again. This cannot be undone."
          confirmLabel="Reset app"
          danger
          onCancel={() => setConfirm(false)}
          onConfirm={async () => { if (await resetAll()) notify('App data reset'); setConfirm(false); }}
        />
      )}
    </div>
  );
}
