/** Locally generated insights using comparisons and conditional logic only. */
import type { Model } from './calc';
import { budgetStats, categoryBreakdown, comparisonDay, monthSpend, noSpendStats } from './calc';
import { addMonths, fmtMonthName } from './dates';
import { fmt } from './money';

const lc = (s: string) => s.toLowerCase();

/** Several short observations for a selected month. */
export function monthInsights(m: Model, month: string): string[] {
  const out: string[] = [];
  const upto = comparisonDay(m, month);
  const prev = addMonths(month, -1);
  const period = upto ? 'the same point last month' : fmtMonthName(prev);
  const cats = categoryBreakdown(m, month);
  if (cats.total === 0 && monthSpend(m, prev) === 0) return [];

  const changes = cats.rows.filter((r) => r.cmpAmount > 0 || r.prevAmount > 0);
  const rising = changes.filter((r) => r.diff > 0).sort((a, b) => b.diff - a.diff)[0];
  const falling = changes.filter((r) => r.diff < 0).sort((a, b) => a.diff - b.diff)[0];

  if (rising) {
    out.push(
      rising.prevAmount === 0
        ? `${rising.category.name}: ${fmt(rising.cmpAmount)} spent, with nothing spent by ${period}.`
        : `${rising.category.name} is up ${fmt(rising.diff)}${rising.diffPct! <= 300 ? ` (${Math.round(rising.diffPct!)}%)` : ''} on ${period}.`,
    );
  }
  if (falling) {
    out.push(
      falling.cmpAmount === 0
        ? `No ${lc(falling.category.name)} spending, down from ${fmt(falling.prevAmount)} at ${period}.`
        : `${falling.category.name} is down ${fmt(-falling.diff)} (${Math.abs(Math.round(falling.diffPct!))}%) on ${period}.`,
    );
  }

  const nowTotal = monthSpend(m, month, upto);
  const prevTotal = monthSpend(m, prev, upto);
  if (prevTotal > 0) {
    const d = nowTotal - prevTotal;
    const p = Math.round((d / prevTotal) * 100);
    if (d !== 0) out.push(`Total spending is ${d > 0 ? 'up' : 'down'} ${fmt(Math.abs(d))} (${Math.abs(p)}%) compared with ${period}.`);
    else out.push(`Total spending is level with ${period}.`);
  }

  const top = cats.rows[0];
  if (top && top.amount > 0) out.push(`${top.category.name} is the highest spending category (${Math.round(top.share)}% of spending).`);

  const ns = noSpendStats(m);
  const nsMonth = ns.history.find((h) => h.month === month);
  if (nsMonth && nsMonth.tracked > 0) {
    let line = `${nsMonth.noSpend} no-spend day${nsMonth.noSpend === 1 ? '' : 's'} from ${nsMonth.tracked} tracked`;
    if (ns.pb && nsMonth.month === ns.pb.month) line += ' — your personal best';
    out.push(line + '.');
  }

  const b = budgetStats(m, month);
  if (b.budget > 0 && b.elapsed > 0) {
    if (b.overspent) out.push(`Budget exceeded by ${fmt(-b.remaining)}.`);
    else if (b.isCurrent)
      out.push(b.variance >= 0 ? `Spending is ${fmt(b.variance)} below the expected level.` : `Spending is ${fmt(-b.variance)} above the expected level.`);
    else out.push(`Finished ${fmt(b.remaining)} under budget.`);
  }
  return out;
}
