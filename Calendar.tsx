import { useState } from 'react';
import type { Transaction } from './types';
import { useStore } from './store';
import { countsForNoSpend, dayState, dayTotals } from './calc';
import { daysInMonth, fmtDateLong, isoDate, parts, weekdayMon } from './dates';
import { fmt } from './money';
import { Confirm, Icon, Modal, Swatch } from './ui';
import { TransactionModal } from './TransactionModal';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STATE_LABEL = { spend: 'spending day', nospend: 'no-spend day', neutral: 'not counted' } as const;

export function MonthCalendar({ month }: { month: string }) {
  const { model } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const { y, m } = parts(month);
  const dim = daysInMonth(month);
  const lead = weekdayMon(`${month}-01`);
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => isoDate(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);

  return (
    <>
      <div className="calendar" role="grid" aria-label="Spending calendar">
        <div className="cal-row cal-head" role="row">
          {WEEKDAYS.map((d) => (
            <div key={d} role="columnheader" className="cal-wd">{d}</div>
          ))}
        </div>
        {Array.from({ length: cells.length / 7 }, (_, r) => (
          <div className="cal-row" role="row" key={r}>
            {cells.slice(r * 7, r * 7 + 7).map((date, i) => {
              if (!date) return <div key={i} className="cal-cell cal-empty" role="gridcell" />;
              const state = dayState(model, date);
              const totals = dayTotals(model, date);
              const isToday = date === model.today;
              return (
                <div role="gridcell" key={date}>
                  <button
                    type="button"
                    className={`cal-cell cal-${state}${isToday ? ' cal-today' : ''}`}
                    onClick={() => setSelected(date)}
                    aria-label={`${fmtDateLong(date)}, ${STATE_LABEL[state]}${totals.noSpend ? `, ${fmt(totals.noSpend)} spent` : ''}${isToday ? ', today' : ''}`}
                  >
                    <span className="cal-num">{parts(date).d}</span>
                    <span className="cal-sub">
                      {state === 'spend' && (totals.noSpend >= 1000 ? `£${Math.round(totals.noSpend / 100)}` : fmt(totals.noSpend))}
                      {state === 'nospend' && <Icon name="check" size={12} stroke={3} />}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <ul className="cal-legend" aria-label="Calendar key">
        <li><span className="legend-dot dot-good" /> No-spend</li>
        <li><span className="legend-dot dot-bad" /> Spending</li>
        <li><span className="legend-dot dot-neutral" /> Not counted</li>
      </ul>
      {selected && <DayModal date={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

function DayModal({ date, onClose }: { date: string; onClose: () => void }) {
  const { model, deleteTransaction, notify } = useStore();
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const totals = dayTotals(model, date);
  const state = dayState(model, date);

  if (editing)
    return (
      <TransactionModal
        title={editing === 'new' ? 'Add purchase' : 'Edit purchase'}
        initialDate={date}
        existing={editing === 'new' ? undefined : editing}
        onClose={() => setEditing(null)}
      />
    );

  if (deleting)
    return (
      <Confirm
        title="Delete purchase"
        message={`Delete ${fmt(deleting.amount)} (${model.catById.get(deleting.categoryId)?.name ?? 'Unknown'}) on ${fmtDateLong(deleting.date)}?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (await deleteTransaction(deleting.id)) notify('Purchase deleted');
          setDeleting(null);
        }}
      />
    );

  return (
    <Modal
      title={fmtDateLong(date)}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary btn-block" onClick={() => setEditing('new')}>
          <Icon name="plus" size={18} /> Add purchase
        </button>
      }
    >
      <div className="day-summary">
        <div>
          <span className="muted small">Total</span>
          <strong className="day-total">{fmt(totals.all)}</strong>
        </div>
        <span className={`pill pill-${state}`}>{state === 'spend' ? 'Spending day' : state === 'nospend' ? 'No-spend day' : 'Not counted'}</span>
      </div>
      {totals.list.length === 0 ? (
        <p className="empty">No purchases recorded for this date.</p>
      ) : (
        <ul className="txn-list">
          {totals.list.map((t) => {
            const c = model.catById.get(t.categoryId);
            return (
              <li key={t.id}>
                <Swatch color={c?.color ?? '#999'} />
                <span className="txn-cat">
                  {c?.name ?? 'Unknown'}
                  {!countsForNoSpend(model, t.categoryId) && <span className="muted small"> · excluded from no-spend</span>}
                </span>
                <span className="txn-amt">{fmt(t.amount)}</span>
                <button type="button" className="icon-btn" onClick={() => setEditing(t)} aria-label={`Edit ${fmt(t.amount)} ${c?.name ?? ''}`}>
                  <Icon name="edit" size={18} />
                </button>
                <button type="button" className="icon-btn" onClick={() => setDeleting(t)} aria-label={`Delete ${fmt(t.amount)} ${c?.name ?? ''}`}>
                  <Icon name="trash" size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
