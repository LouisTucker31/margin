import { useMemo, useState } from 'react';
import { useStore } from './store';
import { currentBudgetStats, fmtWait, fmtWorkingTime, noSpendStats, waitHours, workingTime, type BudgetStats } from './calc';
import { addMonths, fmtDateLong, fmtMonth, fmtMonthName } from './dates';
import { fmt, parsePounds, pct } from './money';
import { Icon, PageHeader, Section, Tile } from './ui';
import { TransactionModal } from './TransactionModal';
import iconUrl from './icon.svg';

export function HomePage() {
  const { model, today } = useStore();
  const [value, setValue] = useState('');
  const [logging, setLogging] = useState(false);
  const settings = model.data.settings;
  const pence = parsePounds(value);
  const valid = pence !== null && pence > 0;
  const wt = valid ? workingTime(pence, settings) : null;
  const wait = valid ? waitHours(pence, settings.waitTiers) : null;
  const budget = useMemo(() => currentBudgetStats(model), [model]);
  const dateParts = fmtDateLong(today).split(' ');

  return (
    <div className="page">
      <PageHeader
        title="Margin"
        eyebrow={`${dateParts[0]} ${dateParts[1]} ${dateParts[2]}`}
        accessory={<img className="lt-icon" src={iconUrl} alt="" width={36} height={36} />}
      />

      <Section title="Purchase calculator" icon="clock" className="calc-card">
        <label htmlFor="purchase-value" className="sr-only">Purchase value in pounds</label>
        <div className={`calc-amount${value ? ' has-value' : ''}`}>
          <span className="calc-currency" aria-hidden="true">£</span>
          <input
            id="purchase-value"
            className="calc-input"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="0"
            value={value}
            style={{ width: `${Math.max(1, value.length) + 0.15}ch` }}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-invalid={value !== '' && !valid}
            aria-describedby="calc-results"
          />
        </div>
        <p className={`calc-hint${value !== '' && !valid ? ' tone-bad' : ''}`}>
          {value === ''
            ? 'Enter a price to see what it really costs.'
            : !valid
              ? 'Enter an amount such as 24.99'
              : !wt
                ? <>Add your income in <a href="#/settings">Settings</a> to see working time.</>
                : '\u00a0'}
        </p>
        <div className="metrics" id="calc-results" aria-live="polite">
          <div className="metric">
            <span className="metric-icon"><Icon name="clock" size={18} /></span>
            <span className="metric-label">Working time</span>
            <span className={`metric-value${valid && wt ? '' : ' is-empty'}`}>{valid ? fmtWorkingTime(wt, settings) : '—'}</span>
          </div>
          <div className="metric">
            <span className="metric-icon"><Icon name="hourglass" size={18} /></span>
            <span className="metric-label">Wait</span>
            <span className={`metric-value${valid ? '' : ' is-empty'}`}>{wait === null ? '—' : fmtWait(wait)}</span>
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-block" onClick={() => setLogging(true)}>
          <Icon name="plus" size={18} stroke={2.4} /> Log purchase
        </button>
      </Section>

      <BudgetCard b={budget} payPeriod={budget.payPeriod} />
      <NoSpendCard />

      {logging && (
        <TransactionModal initialDate={today} initialAmount={valid ? pence : null} onClose={() => setLogging(false)} onSaved={() => setValue('')} />
      )}
    </div>
  );
}

/** Two concentric rings: budget spent (outer) and time elapsed (inner), in the style of Apple Fitness. */
function BudgetRing({ spentPct, elapsedPct, tone }: { spentPct: number | null; elapsedPct: number; tone: 'good' | 'bad' | 'none' }) {
  const R1 = 46, R2 = 32, C1 = 2 * Math.PI * R1, C2 = 2 * Math.PI * R2;
  const spent = spentPct === null ? 1 : Math.min(1, spentPct / 100);
  const elapsed = Math.min(1, elapsedPct / 100);
  return (
    <div className="ring" aria-hidden="true">
      <svg viewBox="0 0 112 112" width="112" height="112">
        <circle cx="56" cy="56" r={R1} className="ring-track ring-track-outer" />
        {spent > 0 && <circle cx="56" cy="56" r={R1} className={`ring-bar ring-${tone}`} strokeDasharray={`${C1 * spent} ${C1}`} />}
        <circle cx="56" cy="56" r={R2} className="ring-track ring-track-inner" />
        {elapsed > 0 && <circle cx="56" cy="56" r={R2} className="ring-bar ring-time" strokeDasharray={`${C2 * elapsed} ${C2}`} />}
      </svg>
      <div className="ring-center">
        <span className="ring-value">{spentPct === null || tone === 'none' ? '—' : pct(spentPct)}</span>
        <span className="ring-label">spent</span>
      </div>
    </div>
  );
}

function BudgetCard({ b, payPeriod }: { b: BudgetStats; payPeriod: boolean }) {
  const word = payPeriod ? 'Period' : 'Month';
  let status: { amount: string; text: string; tone: 'good' | 'bad' | 'none' };
  if (b.budget <= 0) status = { amount: b.spent > 0 ? fmt(b.spent) : '£0', text: b.spent > 0 ? 'spent with no budget set' : 'No budget set yet', tone: b.spent > 0 ? 'bad' : 'none' };
  else if (b.overspent) status = { amount: fmt(-b.remaining), text: 'over budget', tone: 'bad' };
  else if (b.variance >= 0) status = { amount: fmt(b.variance), text: 'below expected spending', tone: 'good' };
  else status = { amount: fmt(-b.variance), text: 'above expected spending', tone: 'bad' };

  return (
    <Section title="Budget" icon="wallet" id="budget" aside={b.label}>
      <div className="budget-summary">
        <BudgetRing spentPct={b.budgetSpentPct} elapsedPct={b.monthElapsedPct} tone={status.tone} />
        <div className="budget-status">
          {b.budget > 0 || b.spent > 0 ? (
            <>
              <span className={`budget-amount tone-${status.tone}`}>{status.amount}</span>
              <span className="budget-text">{status.text}</span>
              <span className="budget-caption">
                {b.overspent ? `Budget ${fmt(b.budget)}` : `${fmt(Math.max(0, b.remaining))} left of ${fmt(b.budget)}`}
              </span>
            </>
          ) : (
            <>
              <span className="budget-text strong">No budget set yet</span>
              <span className="budget-caption">Add your disposable income in <a href="#/settings">Settings</a>.</span>
            </>
          )}
          <ul className="ring-legend">
            <li><span className={`legend-dot dot-${status.tone}`} /> Spent</li>
            <li><span className="legend-dot dot-time" /> {word} elapsed</li>
          </ul>
        </div>
      </div>
      <div className="tiles tiles-3">
        <Tile label="Days left" value={b.daysAfterToday} />
        <Tile label="Elapsed" value={pct(b.monthElapsedPct)} />
        <Tile label="Budget spent" value={b.budgetSpentPct === null ? '—' : pct(b.budgetSpentPct)} tone={b.budgetSpentPct !== null && b.budgetSpentPct > 100 ? 'bad' : undefined} />
      </div>
    </Section>
  );
}

function NoSpendCard() {
  const { model } = useStore();
  const s = useMemo(() => noSpendStats(model), [model]);
  const prevName = fmtMonthName(addMonths(model.currentMonth, -1));
  const t = s.thisMonth;
  const fullMonths = s.history.filter((h) => h.month < model.currentMonth && h.tracked > 0).length;

  let cmp: { value: string; sub: string; tone?: 'good' | 'bad' };
  if (s.samePoint.previous === null) cmp = { value: '—', sub: `No data for ${prevName}` };
  else {
    const d = s.samePoint.current - s.samePoint.previous;
    cmp = {
      value: d === 0 ? 'Level' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`,
      sub: `${s.samePoint.previous} by ${s.samePoint.days} ${prevName.slice(0, 3)}`,
      tone: d > 0 ? 'good' : d < 0 ? 'bad' : undefined,
    };
  }
  const progress = t.tracked > 0 ? (t.noSpend / t.tracked) * 100 : 0;

  return (
    <Section title="No-spend challenge" icon="target" id="nospend" aside={fmtMonthName(model.currentMonth)}>
      <div className="ns-hero">
        <span className="big-num">{t.noSpend}</span>
        <span className="ns-unit">no-spend day{t.noSpend === 1 ? '' : 's'}</span>
      </div>
      <div className="mini-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
      <p className="ns-caption">
        {t.tracked > 0
          ? `${pct(s.pctCompleted)} of ${t.tracked} completed day${t.tracked === 1 ? '' : 's'} without spending`
          : 'Completed days are counted from tomorrow'}
      </p>
      <div className="tiles tiles-2">
        <Tile label="Last month" value={s.lastMonth.tracked > 0 ? s.lastMonth.noSpend : '—'} sub={prevName} />
        <Tile label="Personal best" value={s.pb ? s.pb.noSpend : '—'} sub={s.pb ? fmtMonth(s.pb.month) : 'No full month yet'} />
        <Tile label="Vs last month" value={cmp.value} sub={cmp.sub} tone={cmp.tone} />
        <Tile label="Monthly average" value={s.average === null ? '—' : s.average.toFixed(1)} sub={s.average === null ? 'No full month yet' : `Over ${fullMonths} month${fullMonths === 1 ? '' : 's'}`} />
      </div>
    </Section>
  );
}
