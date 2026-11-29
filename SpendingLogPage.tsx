import { useMemo, useState } from 'react';
import type { Transaction } from './types';
import { useStore } from './store';
import { budgetStats, categoryBreakdown, comparisonDay, fmtWorkingTime, monthNoSpend, monthSpend, workingTime } from './calc';
import { monthInsights } from './insights';
import { addMonths, fmtDate, fmtMonth, fmtMonthName, parts } from './dates';
import { fmt, pct } from './money';
import { Icon, KV, PageHeader, Section, Swatch } from './ui';
import { MonthCalendar } from './Calendar';
import { CategoryChart, NoSpendChart, TotalChart } from './Charts';
import { TransactionModal } from './TransactionModal';

export function SpendingLogPage() {
  const { model } = useStore();
  const [month, setMonth] = useState(model.currentMonth);

  return (
    <div className="page">
      <PageHeader title="Spending Log" />

      <section className="card cal-card" aria-label="Spending calendar">
        <div className="cal-header">
          <div className="month-pick">
            <span className="month-label" aria-hidden="true">
              {fmtMonthName(month)} <span className="month-year">{month.slice(0, 4)}</span>
              <Icon name="down" size={16} stroke={2.4} />
            </span>
            <input type="month" aria-label="Choose month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </div>
          <div className="cal-arrows">
            {month !== model.currentMonth && (
              <button type="button" className="today-btn" onClick={() => setMonth(model.currentMonth)}>Today</button>
            )}
            <button type="button" className="round-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
              <Icon name="left" size={20} stroke={2.2} />
            </button>
            <button type="button" className="round-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
              <Icon name="right" size={20} stroke={2.2} />
            </button>
          </div>
        </div>
        <MonthCalendar month={month} />
      </section>

      <Overview month={month} />
      <Breakdown month={month} />
      <Insights month={month} />
      {model.data.transactions.length > 0 && (
        <>
          <CategoryChart />
          <TotalChart />
          <NoSpendChart />
        </>
      )}
    </div>
  );
}

function Overview({ month }: { month: string }) {
  const { model } = useStore();
  const b = budgetStats(model, month);
  const ns = monthNoSpend(model, month);
  const prev = addMonths(month, -1);
  const prevNs = monthNoSpend(model, prev);
  const upto = comparisonDay(model, month);
  const nowCmp = monthSpend(model, month, upto);
  const prevCmp = monthSpend(model, prev, upto);
  const diff = nowCmp - prevCmp;
  const future = month > model.currentMonth;

  return (
    <Section title="Overview" icon="list" aside={fmtMonth(month)}>
      <dl className="kv">
        <KV label="Total expenditure" value={fmt(b.spentAll)} sub={b.excludedSpend > 0 ? `${fmt(b.excludedSpend)} excluded from budget` : undefined} />
        <KV label="Monthly budget" value={fmt(b.budget)} />
        <KV
          label={b.overspent ? 'Over budget' : b.isPast ? 'Unused budget' : 'Remaining budget'}
          value={fmt(Math.abs(b.remaining))}
          tone={b.overspent ? 'bad' : b.isPast && b.budget > 0 ? 'good' : undefined}
        />
        <KV label="Budget used" value={b.budgetSpentPct === null ? 'No budget' : pct(b.budgetSpentPct)} tone={b.budgetSpentPct !== null && b.budgetSpentPct > 100 ? 'bad' : undefined} />
        <KV label="Average daily spend" value={b.avgDaily === null ? '—' : fmt(Math.round(b.avgDaily))} sub={b.isCurrent ? `over ${b.elapsed} day${b.elapsed === 1 ? '' : 's'} so far` : undefined} />
        <KV label="Working time" value={b.spentAll > 0 ? fmtWorkingTime(workingTime(b.spentAll, model.data.settings), model.data.settings) : '—'} />
        <KV
          label={upto ? 'Vs same point last month' : `Vs ${fmtMonthName(prev)}`}
          value={future ? '—' : prevCmp === 0 && nowCmp === 0 ? '£0.00' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${fmt(Math.abs(diff))}`}
          sub={!future && prevCmp > 0 ? `${diff > 0 ? 'up' : diff < 0 ? 'down' : 'level'} ${Math.abs(Math.round((diff / prevCmp) * 100))}%` : !future ? `Previous: ${fmt(prevCmp)}` : undefined}
          tone={diff < 0 ? 'good' : diff > 0 ? 'bad' : undefined}
        />
        <KV label="Spending days" value={ns.spendDays} />
        <KV label="No-spend days" value={ns.tracked > 0 ? ns.noSpend : '—'} sub={ns.tracked > 0 ? `of ${ns.tracked} tracked` : 'No tracked days'} />
        <KV label={`No-spend days in ${fmtMonthName(prev)}`} value={prevNs.tracked > 0 ? prevNs.noSpend : '—'} />
      </dl>
    </Section>
  );
}

function Breakdown({ month }: { month: string }) {
  const { model } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const data = useMemo(() => categoryBreakdown(model, month), [model, month]);
  const prevName = fmtMonthName(addMonths(month, -1));
  const visible = data.rows.filter((r) => r.amount > 0 || r.prevAmount > 0);

  return (
    <Section title="Categories" icon="bars" aside={data.partial ? `vs ${prevName.slice(0, 3)} 1–${parts(model.today).d}` : `vs ${prevName}`}>
      {data.total === 0 && data.rows.every((r) => r.prevAmount === 0) ? (
        <p className="empty">No expenditure recorded in {fmtMonth(month)}.</p>
      ) : (
        <ul className="breakdown">
          {visible.map((r) => {
            const isOpen = open === r.category.id;
            const txns = (model.byMonth.get(month) ?? []).filter((t) => t.categoryId === r.category.id).sort((a, b) => b.date.localeCompare(a.date));
            const change =
              r.diff === 0 ? 'No change' : r.diffPct === null ? `+${fmt(r.diff)} · new` : `${r.diff > 0 ? '+' : '−'}${fmt(Math.abs(r.diff))} · ${r.diff > 0 ? '+' : '−'}${Math.abs(Math.round(r.diffPct))}%`;
            return (
              <li key={r.category.id} className={r.amount === 0 ? 'is-zero' : ''}>
                <button type="button" className="bd-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.category.id)} disabled={txns.length === 0}>
                  <Swatch color={r.category.color} />
                  <span className="bd-name">{r.category.name}</span>
                  <span className="bd-amt">{fmt(r.amount)}</span>
                  <span className="bd-share">{r.amount > 0 ? pct(r.share) : ''}</span>
                  <span className={`bd-change ${r.diff > 0 ? 'tone-bad' : r.diff < 0 ? 'tone-good' : 'muted'}`}>{change}</span>
                  <span className="bd-bar" aria-hidden="true">
                    <span style={{ width: `${r.share}%`, background: r.category.color }} />
                  </span>
                </button>
                {isOpen && (
                  <ul className="txn-list txn-list-inset">
                    {txns.map((t) => (
                      <li key={t.id}>
                        <span className="txn-date">{fmtDate(t.date)}</span>
                        <span className="txn-amt">{fmt(t.amount)}</span>
                        <button type="button" className="icon-btn" onClick={() => setEditing(t)} aria-label={`Edit ${fmt(t.amount)} on ${fmtDate(t.date)}`}>
                          <Icon name="edit" size={18} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {editing && <TransactionModal initialDate={editing.date} existing={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function Insights({ month }: { month: string }) {
  const { model } = useStore();
  const items = useMemo(() => monthInsights(model, month), [model, month]);
  return (
    <Section title="Insights" icon="sparkles">
      {items.length === 0 ? <p className="empty">Insights appear once there is expenditure to compare.</p> : (
        <ul className="insight-list">{items.map((t) => <li key={t}>{t}</li>)}</ul>
      )}
    </Section>
  );
}
