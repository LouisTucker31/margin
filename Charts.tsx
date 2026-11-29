import { useMemo, useState } from 'react';
import {
  Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useStore } from './store';
import { budgetFor, countsForBudget, hasTracking, monthSpend, noSpendStats, rangeMonths, type Range } from './calc';
import { fmtMonth, fmtMonthShort } from './dates';
import { fmt } from './money';
import { Section, Segmented, Swatch } from './ui';

const RANGES: { value: Range; label: string }[] = [
  { value: 3, label: '3M' },
  { value: 6, label: '6M' },
  { value: 12, label: '12M' },
  { value: 'all', label: 'All' },
];

const AXIS = { stroke: 'rgba(60,60,67,0.6)', fontSize: 11, tickLine: false, axisLine: false } as const;
const GRID = <CartesianGrid stroke="rgba(60,60,67,0.12)" strokeDasharray="2 4" vertical={false} />;
const poundsTick = (v: number) => `£${v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v}`;

interface TipRow { name: string; value: string; color?: string }
function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="chart-tip">
      <div className="chart-tip-title">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="chart-tip-row">
          {r.color && <Swatch color={r.color} />}
          <span>{r.name}</span>
          <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  );
}

function RangeControl({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return <Segmented label="Time range" value={value} options={RANGES} onChange={onChange} full />;
}

export function CategoryChart() {
  const { model } = useStore();
  const [range, setRange] = useState<Range>(6);
  const [shown, setShown] = useState<string>('all');
  const months = rangeMonths(model, range);
  const cats = model.data.categories.filter((c) => !c.archived || months.some((mo) => monthSpend(model, mo, undefined, (id) => id === c.id) > 0));
  const rows = useMemo(
    () =>
      months.map((mo) => {
        const row: Record<string, number | string> = { month: mo };
        for (const c of cats) row[c.id] = monthSpend(model, mo, undefined, (id) => id === c.id) / 100;
        return row;
      }),
    [model, months.join(), cats.map((c) => c.id).join()],
  );
  const selected = shown === 'all' || !cats.some((c) => c.id === shown) ? 'all' : shown;
  const visibleCats = selected === 'all' ? cats : cats.filter((c) => c.id === selected);

  return (
    <Section title="By category" icon="line">
      <RangeControl value={range} onChange={setRange} />
      <div className="chart-filter">
        <label htmlFor="cat-filter" className="sr-only">Category</label>
        <select id="cat-filter" value={selected} onChange={(e) => setShown(e.target.value)}>
          <option value="all">All</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
      <div className="chart" role="img" aria-label={`Monthly expenditure by category, ${fmtMonth(months[0])} to ${fmtMonth(months[months.length - 1])}`}>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={rows} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            {GRID}
            <XAxis dataKey="month" tickFormatter={fmtMonthShort} {...AXIS} minTickGap={8} />
            <YAxis tickFormatter={poundsTick} {...AXIS} width={48} />
            <Tooltip
              cursor={{ stroke: '#c9cbcf' }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <Tip
                    title={fmtMonth(String(label))}
                    rows={[...payload]
                      .sort((a, b) => Number(b.value) - Number(a.value))
                      .filter((p) => Number(p.value) > 0)
                      .map((p) => ({ name: String(p.name), value: fmt(Math.round(Number(p.value) * 100)), color: String(p.color) }))}
                  />
                ) : null
              }
            />
            {visibleCats.map((c) => (
              <Line key={c.id} type="monotone" dataKey={c.id} name={c.name} stroke={c.color} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {selected === 'all' && visibleCats.length > 0 && (
        <ul className="chart-legend">
          {visibleCats.map((c) => (
            <li key={c.id}><Swatch color={c.color} /> {c.name}</li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function TotalChart() {
  const { model } = useStore();
  const [range, setRange] = useState<Range>(6);
  const months = rangeMonths(model, range);
  const anyExcluded = model.data.categories.some((c) => c.excludeFromBudget);
  const rows = months.map((mo) => ({
    month: mo,
    spend: monthSpend(model, mo, undefined, (c) => countsForBudget(model, c)) / 100,
    budget: budgetFor(model, mo) / 100,
  }));
  return (
    <Section title="Total expenditure" icon="bars">
      <RangeControl value={range} onChange={setRange} />
      <div className="chart" role="img" aria-label="Total monthly expenditure against monthly budget">
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barCategoryGap="28%">
            {GRID}
            <XAxis dataKey="month" tickFormatter={fmtMonthShort} {...AXIS} minTickGap={8} />
            <YAxis tickFormatter={poundsTick} {...AXIS} width={48} />
            <Tooltip
              cursor={{ fill: 'rgba(20,22,26,0.04)' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                const diff = Math.round((r.budget - r.spend) * 100);
                return (
                  <Tip
                    title={fmtMonth(String(label))}
                    rows={[
                      { name: 'Spent', value: fmt(Math.round(r.spend * 100)), color: 'var(--accent)' },
                      { name: 'Budget', value: fmt(Math.round(r.budget * 100)) },
                      { name: diff >= 0 ? 'Under budget' : 'Over budget', value: fmt(Math.abs(diff)) },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="spend" name="Spent" fill="var(--accent)" radius={[6, 6, 6, 6]} isAnimationActive={false} maxBarSize={36} />
            <Line type="stepAfter" dataKey="budget" name="Budget" stroke="#14161a" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="chart-legend">
        <li><span className="key key-bar" /> Expenditure</li>
        <li><span className="key key-dash" /> Budget for each month</li>
      </ul>
      {anyExcluded && <p className="note">Excludes categories removed from budget calculations.</p>}
    </Section>
  );
}

export function NoSpendChart() {
  const { model } = useStore();
  const [range, setRange] = useState<Range>(6);
  const months = rangeMonths(model, range);
  const stats = useMemo(() => noSpendStats(model), [model]);
  const byMonth = new Map(stats.history.map((h) => [h.month, h]));
  const rows = months.map((mo, i) => {
    const h = byMonth.get(mo);
    const tracked = h && h.tracked > 0 && hasTracking(model, mo);
    const window = months.slice(Math.max(0, i - 2), i + 1).map((x) => byMonth.get(x)).filter((x) => x && x.tracked > 0);
    return {
      month: mo,
      days: tracked ? h!.noSpend : null,
      tracked: h?.tracked ?? 0,
      trend: tracked && window.length ? window.reduce((s, x) => s + x!.noSpend, 0) / window.length : null,
    };
  });
  const best = Math.max(0, ...stats.history.filter((h) => h.tracked > 0).map((h) => h.noSpend));
  return (
    <Section title="No-spend days" icon="target">
      <RangeControl value={range} onChange={setRange} />
      <div className="chart" role="img" aria-label="No-spend days per month with personal best and average">
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barCategoryGap="28%">
            {GRID}
            <XAxis dataKey="month" tickFormatter={fmtMonthShort} {...AXIS} minTickGap={8} />
            <YAxis allowDecimals={false} {...AXIS} width={40} domain={[0, (max: number) => Math.max(5, Math.ceil(max + 1))]} />
            <Tooltip
              cursor={{ fill: 'rgba(20,22,26,0.04)' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as (typeof rows)[number];
                return (
                  <Tip
                    title={fmtMonth(String(label))}
                    rows={
                      r.days === null
                        ? [{ name: 'Not tracked', value: '—' }]
                        : [
                            { name: 'No-spend days', value: String(r.days), color: 'var(--good)' },
                            { name: 'Tracked days', value: String(r.tracked) },
                            ...(r.trend !== null ? [{ name: '3-month average', value: r.trend.toFixed(1) }] : []),
                          ]
                    }
                  />
                );
              }}
            />
            <Bar dataKey="days" name="No-spend days" fill="var(--good)" radius={[6, 6, 6, 6]} isAnimationActive={false} maxBarSize={36} />
            <Line type="monotone" dataKey="trend" name="3-month average" stroke="#14161a" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
            {best > 0 && <ReferenceLine y={best} stroke="#14161a" strokeDasharray="2 4" ifOverflow="extendDomain" />}
            {stats.average !== null && <ReferenceLine y={stats.average} stroke="#9a9da3" strokeDasharray="6 4" ifOverflow="extendDomain" />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="chart-legend">
        <li><span className="key key-good" /> No-spend days</li>
        <li><span className="key key-line" /> 3-month average</li>
        <li><span className="key key-dot" /> Personal best ({best})</li>
        <li><span className="key key-dash-muted" /> Monthly average ({stats.average === null ? '—' : stats.average.toFixed(1)})</li>
      </ul>
    </Section>
  );
}
