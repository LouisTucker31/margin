import { useMemo, useState } from 'react';
import { useStore } from './store';
import { budgetStats, fmtWait, fmtWorkingTime, noSpendStats, waitHours, workingTime, type BudgetStats } from './calc';
import { homeInsight } from './insights';
import { addMonths, fmtDateTime, fmtMonth, fmtMonthName } from './dates';
import { fmt, parsePounds, pct } from './money';
import { Section, Stat } from './ui';
import { TransactionModal } from './TransactionModal';

export function HomePage() {
  const { model, today } = useStore();
  const [value, setValue] = useState('');
  const [logging, setLogging] = useState(false);
  const settings = model.data.settings;
  const pence = parsePounds(value);
  const valid = pence !== null && pence > 0;
  const wt = valid ? workingTime(pence, settings) : null;
  const wait = valid ? waitHours(pence, settings.waitTiers) : null;
  const waitUntil = wait ? new Date(Date.now() + wait * 3600_000) : null;
  const insight = useMemo(() => homeInsight(model), [model]);

  return (
    <div className="page">
      <Section title="Purchase calculator" id="calc">
        <div className="calc">
          <label htmlFor="purchase-value" className="sr-only">Purchase value</label>
          <div className="money-input money-input-lg">
            <span aria-hidden="true">£</span>
            <input
              id="purchase-value"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={value !== '' && !valid}
              aria-describedby="calc-results"
            />
          </div>
          {value !== '' && !valid && <p className="field-error">Enter an amount such as 24.99</p>}
          <dl className="calc-results" id="calc-results" aria-live="polite">
            <div>
              <dt>Working time</dt>
              <dd className={valid ? '' : 'muted'}>{valid ? fmtWorkingTime(wt) : '—'}</dd>
            </div>
            <div>
              <dt>Recommended wait</dt>
              <dd className={valid ? '' : 'muted'}>
                {wait === null ? '—' : fmtWait(wait)}
                {waitUntil && <span className="dd-sub">Until {fmtDateTime(waitUntil)}</span>}
              </dd>
            </div>
          </dl>
          {valid && !wt && (
            <p className="calc-hint">Add your income in <a href="#/settings">Settings</a> to see working time.</p>
          )}
          <button type="button" className="btn btn-primary btn-block" onClick={() => setLogging(true)}>
            Log purchase
          </button>
        </div>
      </Section>

      <p className="insight" role="status">{insight}</p>

      <BudgetTracker b={budgetStats(model)} />
      <NoSpend />

      {logging && (
        <TransactionModal
          initialDate={today}
          initialAmount={valid ? pence : null}
          onClose={() => setLogging(false)}
          onSaved={() => setValue('')}
        />
      )}
    </div>
  );
}

export function BudgetMeter({ b }: { b: BudgetStats }) {
  const spentPct = b.budgetSpentPct;
  const fill = spentPct === null ? 100 : Math.min(100, spentPct);
  const ahead = b.variance >= 0 && !b.overspent;
  return (
    <div className="meter-wrap">
      <div className={`meter ${ahead ? 'is-good' : 'is-bad'}`} aria-hidden="true">
        <div className="meter-fill" style={{ width: `${fill}%` }} />
        {b.elapsed > 0 && b.elapsed < b.dim && <div className="meter-mark" style={{ left: `${b.monthElapsedPct}%` }} />}
      </div>
      <div className="meter-legend">
        <span><span className="key key-fill" /> Budget spent {pct(spentPct)}</span>
        <span><span className="key key-mark" /> Month elapsed {pct(b.monthElapsedPct)}</span>
      </div>
    </div>
  );
}

function budgetHeadline(b: BudgetStats): { text: string; tone: 'good' | 'bad' | null } {
  if (b.budget <= 0) return { text: b.spent > 0 ? `${fmt(b.spent)} spent with no budget set` : 'No budget set for this month', tone: b.spent > 0 ? 'bad' : null };
  if (b.overspent) return { text: `Overspent by ${fmt(-b.remaining)}`, tone: 'bad' };
  if (b.variance >= 0) return { text: `${fmt(b.variance)} below expected spending`, tone: 'good' };
  return { text: `${fmt(-b.variance)} above expected spending`, tone: 'bad' };
}

function BudgetTracker({ b }: { b: BudgetStats }) {
  const head = budgetHeadline(b);
  let allowance: { value: string; sub: string; tone?: 'good' | 'bad' };
  if (b.overspent) allowance = { value: '£0.00', sub: 'Budget overspent – no allowance left', tone: 'bad' };
  else if (b.remainingDaily === null) allowance = { value: fmt(b.remaining), sub: 'Last day of the month – available today' };
  else
    allowance = {
      value: fmt(Math.round(b.remainingDaily)),
      sub: `per day for the remaining ${b.daysAfterToday} day${b.daysAfterToday === 1 ? '' : 's'}`,
      tone: b.remainingDaily >= b.originalDaily ? 'good' : 'bad',
    };

  return (
    <Section title={`Budget · ${fmtMonth(b.month)}`} id="budget">
      <p className={`headline ${head.tone ? `tone-${head.tone}` : ''}`}>
        {head.tone && <span className="status-dot" aria-hidden="true" />}
        {head.text}
      </p>
      <p className="muted small">
        {b.budget > 0 && !b.overspent ? (b.variance >= 0 ? 'Ahead of target – ' : 'Behind target – ') : ''}
        expected spend by today is {fmt(b.expected)}.
      </p>
      <BudgetMeter b={b} />
      <dl className="stats">
        <Stat label="Monthly budget" value={fmt(b.budget)} />
        <Stat label="Spent today" value={fmt(b.spentToday)} />
        <Stat label="Spent this month" value={fmt(b.spent)} />
        <Stat
          label={b.overspent ? 'Overspent by' : 'Remaining budget'}
          value={fmt(Math.abs(b.remaining))}
          tone={b.overspent ? 'bad' : undefined}
        />
        <Stat label="Original daily allowance" value={fmt(Math.round(b.originalDaily))} />
        <Stat label="Remaining daily allowance" value={allowance.value} sub={allowance.sub} tone={allowance.tone} />
        <Stat label="Average daily spend" value={b.avgDaily === null ? '—' : fmt(Math.round(b.avgDaily))} />
        <Stat label="Days remaining" value={b.daysAfterToday} sub="after today" />
        <Stat label="Month elapsed" value={pct(b.monthElapsedPct)} />
        <Stat label="Budget spent" value={b.budgetSpentPct === null ? 'No budget' : pct(b.budgetSpentPct)} tone={b.budgetSpentPct !== null && b.budgetSpentPct > 100 ? 'bad' : undefined} />
        <Stat
          label={b.variance >= 0 ? 'Below expected' : 'Above expected'}
          value={fmt(Math.abs(b.variance))}
          tone={b.budget > 0 ? (b.variance >= 0 ? 'good' : 'bad') : undefined}
        />
      </dl>
      {b.excludedSpend > 0 && <p className="note">{fmt(b.excludedSpend)} in excluded categories is not counted against the budget.</p>}
    </Section>
  );
}

function NoSpend() {
  const { model } = useStore();
  const s = useMemo(() => noSpendStats(model), [model]);
  const prevName = fmtMonthName(addMonths(model.currentMonth, -1));
  const t = s.thisMonth;

  let pbLine: { value: string; sub?: string; tone?: 'good' | 'bad' };
  if (!s.pb) pbLine = { value: '—', sub: 'Builds after your first tracked month' };
  else if (t.noSpend > s.pb.noSpend) pbLine = { value: 'Beaten', sub: `New best: ${t.noSpend} days`, tone: 'good' };
  else if (!s.achievable) pbLine = { value: 'Out of reach', sub: `Needs ${s.needed} more; ${s.possibleRemaining} day${s.possibleRemaining === 1 ? '' : 's'} left` };
  else pbLine = { value: `${s.needed} more`, sub: `${s.possibleRemaining} possible day${s.possibleRemaining === 1 ? '' : 's'} left` };

  let cmp: { value: string; sub: string; tone?: 'good' | 'bad' };
  if (s.samePoint.previous === null) cmp = { value: '—', sub: `No tracked days in ${prevName}` };
  else {
    const d = s.samePoint.current - s.samePoint.previous;
    cmp = {
      value: d === 0 ? 'Level' : `${d > 0 ? '+' : '−'}${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'}`,
      sub: `${s.samePoint.previous} by day ${s.samePoint.days} of ${prevName}`,
      tone: d > 0 ? 'good' : d < 0 ? 'bad' : undefined,
    };
  }

  return (
    <Section title="No-spend challenge" id="nospend">
      <p className="headline">
        <span className="big-num">{t.noSpend}</span> no-spend day{t.noSpend === 1 ? '' : 's'} this month
      </p>
      <p className="muted small">
        {t.tracked > 0
          ? `${pct(s.pctCompleted)} of ${t.tracked} completed tracked day${t.tracked === 1 ? '' : 's'} without spending.`
          : 'Completed days will be counted from tomorrow.'}
      </p>
      <dl className="stats">
        <Stat label={`Last month (${prevName})`} value={s.lastMonth.tracked > 0 ? s.lastMonth.noSpend : '—'} />
        <Stat label="Personal best" value={s.pb ? s.pb.noSpend : '—'} sub={s.pb ? fmtMonth(s.pb.month) : undefined} />
        <Stat label="To beat personal best" value={pbLine.value} sub={pbLine.sub} tone={pbLine.tone} />
        <Stat label="Vs same point last month" value={cmp.value} sub={cmp.sub} tone={cmp.tone} />
        <Stat label="Monthly average" value={s.average === null ? '—' : s.average.toFixed(1)} />
      </dl>
    </Section>
  );
}
