import { useEffect, useState } from 'react';
import type { Category, Settings } from './types';
import { useStore } from './store';
import { parsePounds, penceToInput } from './money';
import { Confirm, Group, Icon, PageHeader } from './ui';
import { ImportExport } from './ImportExport';
import { PAYDAY_OPTIONS, nextPayday, ordinal, type PaydayKind, type PaydaySetting } from './payday';
import { fmtDayShort } from './dates';

export function SettingsPage() {
  return (
    <div className="page">
      <PageHeader title="Settings" />
      <IncomeSettings />
      <BudgetSettings />
      <CategorySettings />
      <ImportExport />
      <ResetApp />
    </div>
  );
}

/* ---------- Inline input row (iOS Settings style) ---------- */

function InputRow({
  label, value, onCommit, validate, prefix, suffix, placeholder, inputMode = 'decimal', format,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  validate: (v: string) => string | null;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  inputMode?: 'decimal' | 'numeric';
  /** Optional live formatter, e.g. adding thousands separators while typing. */
  format?: (v: string) => string;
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
    <>
      <label className="row">
        <span className="row-label">{label}</span>
        <span className="row-field">
          {prefix && draft && <span className="row-affix">{prefix}</span>}
          <input
            className="row-input"
            inputMode={inputMode}
            enterKeyHint="done"
            placeholder={placeholder ?? 'Not set'}
            value={draft}
            onChange={(e) => setDraft(format ? format(e.target.value) : e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-invalid={!!err}
            style={{ width: draft ? `${draft.length + 0.6}ch` : '5.5em' }}
          />
          {suffix && draft && <span className="row-affix">{suffix}</span>}
        </span>
      </label>
      {err && <p className="row-error" role="alert">{err}</p>}
    </>
  );
}

// Blank is allowed everywhere and means "not set" (stored as 0).
const num = (min: number, max: number, label: string) => (v: string) => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return !Number.isFinite(n) || n < min || n > max ? `${label} must be between ${min} and ${max}.` : null;
};
const money = (v: string) => (v.trim() === '' || parsePounds(v) !== null ? null : 'Enter an amount such as 1,250.00');
const toNum = (v: string) => (v.trim() === '' ? 0 : Number(v));
const toPence = (v: string) => (v.trim() === '' ? 0 : parsePounds(v)!);
const showNum = (n: number) => (n ? String(n) : '');
/** Adds thousands separators as you type: 50000 → 50,000; keeps up to two decimal places. */
const groupMoney = (v: string) => {
  const clean = v.replace(/[^\d.]/g, '');
  const dot = clean.indexOf('.');
  const whole = (dot >= 0 ? clean.slice(0, dot) : clean).replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dot >= 0 ? `${whole}.${clean.slice(dot + 1).replace(/\./g, '').slice(0, 2)}` : whole;
};
const showPence = (p: number) => (p ? groupMoney(p % 100 === 0 ? String(p / 100) : penceToInput(p)) : '');

/* ---------- Income ---------- */

function IncomeSettings() {
  const { data, updateSettings, notify } = useStore();
  const s = data.settings;
  const save = async (patch: Partial<Settings>) => {
    if (await updateSettings(patch)) notify('Saved');
  };
  return (
    <Group header="Income" footer="Used to show how long you would need to work to pay for a purchase.">
      <InputRow label="Annual salary" prefix="£" value={showPence(s.annualSalary)} validate={money} format={groupMoney} onCommit={(v) => save({ annualSalary: toPence(v) })} />
      <InputRow label="Salary deduction" suffix="%" value={showNum(s.deductionPct)} validate={num(0, 99, 'Deduction')} onCommit={(v) => save({ deductionPct: toNum(v) })} />
      <InputRow label="Weeks per year" value={showNum(s.weeksPerYear)} validate={num(1, 53, 'Weeks')} onCommit={(v) => save({ weeksPerYear: toNum(v) })} />
      <InputRow label="Days per week" value={showNum(s.daysPerWeek)} validate={num(1, 7, 'Days')} onCommit={(v) => save({ daysPerWeek: toNum(v) })} />
      <InputRow label="Hours per day" value={showNum(s.hoursPerDay)} validate={num(0.5, 24, 'Hours')} onCommit={(v) => save({ hoursPerDay: toNum(v) })} />
    </Group>
  );
}

/* ---------- Budget ---------- */

function BudgetSettings() {
  const { data, model, setIncome, updateSettings, notify } = useStore();
  const payday = data.settings.payday;
  const next = nextPayday(model.today, payday);
  const savePayday = async (patch: Partial<PaydaySetting>) => {
    if (await updateSettings({ payday: { ...payday, ...patch } })) notify('Payday saved');
  };
  return (
    <Group
      header="Budget"
      footer={
        next
          ? `Next payday: ${fmtDayShort(next)}. Your budget runs from each payday to the day before the next. Paydays on a weekend or bank holiday move to the working day before.`
          : 'Your disposable income is your monthly budget. Without a payday, the budget runs by calendar month.'
      }
    >
      <InputRow
        label="Disposable income"
        prefix="£"
        value={showPence(data.settings.monthlyIncome)}
        validate={money}
        format={groupMoney}
        onCommit={async (v) => (await setIncome(toPence(v))) && notify('Saved')}
      />
      <label className="row">
        <span className="row-label">Payday</span>
        <span className="row-select">
          <select value={payday.kind} onChange={(e) => savePayday({ kind: e.target.value as PaydayKind })}>
            <option value="none">Not set</option>
            {PAYDAY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <Icon name="updown" size={15} />
        </span>
      </label>
      {payday.kind === 'date' && (
        <label className="row">
          <span className="row-label">Day of the month</span>
          <span className="row-select">
            <select value={payday.day} onChange={(e) => savePayday({ day: Number(e.target.value) })}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{ordinal(d)}</option>
              ))}
            </select>
            <Icon name="updown" size={15} />
          </span>
        </label>
      )}
    </Group>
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
    <Group header="Spending categories" footer={active.length ? 'Tap a name to rename it. Renaming applies from this month onwards.' : 'Add a category to start logging purchases.'}>
      <div className="row row-add">
        <button type="button" className="add-dot" onClick={add} aria-label="Add category"><Icon name="plus" size={16} stroke={3} /></button>
        <input
          className="row-text"
          aria-label="New category"
          placeholder="Add category"
          enterKeyHint="done"
          value={name}
          onChange={(e) => { setName(e.target.value); setErr(null); }}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        {name.trim() && <button type="button" className="text-btn" onClick={add}>Add</button>}
      </div>
      {err && <p className="row-error" role="alert">{err}</p>}
      {active.map((c) => (
        <div key={c.id} className="row cat-row">
          <span className="cat-colour" style={{ background: c.color }} aria-hidden="true" />
          <RenameInput cat={c} taken={(n) => nameTaken(n, c.id)} onSave={async (n) => { if (await renameCategory(c.id, n)) notify(`Renamed to ${n}`); }} />
          <button type="button" className="icon-btn icon-btn-danger" onClick={() => setConfirmDel(c)} aria-label={`Delete ${c.name}`}>
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      {confirmDel && (
        <Confirm
          title={`Delete “${confirmDel.name}”?`}
          message={
            data.transactions.some((t) => t.categoryId === confirmDel.id)
              ? 'It will no longer be available for new purchases. Purchases already recorded in this category are kept.'
              : 'This category has no purchases.'
          }
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDel(null)}
          onConfirm={async () => { if (await removeCategory(confirmDel.id)) notify(`${confirmDel.name} deleted`); setConfirmDel(null); }}
        />
      )}
    </Group>
  );
}

function RenameInput({ cat, onSave, taken }: { cat: Category; onSave: (n: string) => void; taken: (n: string) => boolean }) {
  const [v, setV] = useState(cat.name);
  const [err, setErr] = useState(false);
  useEffect(() => setV(cat.name), [cat.name]);
  return (
    <input
      className={`row-text cat-name${err ? ' is-invalid' : ''}`}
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
    <Group footer="Deletes all purchases, categories and settings on this device.">
      <button type="button" className="row row-button row-destructive" onClick={() => setConfirm(true)}>Reset App</button>
      {confirm && (
        <Confirm
          title="Reset app?"
          message="This deletes all expenditure, categories and settings on this device and starts again. This cannot be undone."
          confirmLabel="Reset"
          danger
          onCancel={() => setConfirm(false)}
          onConfirm={async () => { if (await resetAll()) notify('App data reset'); setConfirm(false); }}
        />
      )}
    </Group>
  );
}
