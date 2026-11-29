/** Locally generated insights using comparisons and conditional logic only. */
import type { Model } from './calc';
import { budgetStats, categoryBreakdown, comparisonDay, monthSpend, noSpendStats } from './calc';
import { addMonths, fmtMonthName } from './dates';
import { fmt } from './money';

interface Insight {
  text: string;
  score: number;
}

const NUM_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const numWord = (n: number) => (n <= 10 ? NUM_WORDS[n] : String(n));
const lc = (s: string) => s.toLowerCase();

/** Pick the single most meaningful insight for the current month. */
export function homeInsight(m: Model): string {
  const b = budgetStats(m);
  const ns = noSpendStats(m);
  const cats = categoryBreakdown(m, m.currentMonth);
  const c: Insight[] = [];

  if (b.budget > 0 && b.overspent) {
    c.push({ text: `You have exceeded this month’s budget by ${fmt(-b.remaining)}.`, score: 100 });
  }

  // Rising categories vs the equivalent point last month (needs a meaningful absolute change).
  for (const r of cats.rows) {
    if (r.diffPct !== null && r.diffPct >= 25 && r.diff >= 1000) {
      c.push({
        text:
          r.diffPct > 300
            ? `Watch your ${lc(r.category.name)} spending. It’s ${fmt(r.diff)} higher than at the same point last month.`
            : `Watch your ${lc(r.category.name)} spending. It’s up ${Math.round(r.diffPct)}% on the same point last month.`,
        score: 60 + Math.min(30, r.diff / 500),
      });
    }
  }

  if (ns.pb && ns.thisMonth.noSpend > ns.pb.noSpend) {
    c.push({ text: `New personal best: ${ns.thisMonth.noSpend} no-spend days this month.`, score: 85 });
  } else if (ns.needed !== null && ns.achievable && ns.needed > 0 && ns.needed <= 3) {
    c.push({ text: `${numWord(ns.needed)} more no-spend day${ns.needed === 1 ? '' : 's'} to beat your personal best.`, score: 75 });
  }

  if (b.budget > 0 && !b.overspent && b.elapsed > 0) {
    const v = b.variance;
    if (v < -500) c.push({ text: `You’re ${fmt(-v)} above your expected expenditure for this point in the month.`, score: 70 + Math.min(20, -v / 1000) });
    else if (v > 500) c.push({ text: `You’re ${fmt(v)} below your expected expenditure.`, score: 50 + Math.min(15, v / 1000) });
  }

  if (b.budget > 0 && b.remainingDaily !== null && !b.overspent) {
    const diff = b.remainingDaily - b.originalDaily;
    if (diff >= 50) c.push({ text: `Your remaining daily allowance has increased to ${fmt(Math.round(b.remainingDaily))}.`, score: 45 });
    else if (diff <= -50) c.push({ text: `Your remaining daily allowance has fallen to ${fmt(Math.round(b.remainingDaily))}.`, score: 55 });
  }

  const top = cats.rows[0];
  if (top && top.amount > 0) c.push({ text: `${top.category.name} is your highest spending category this month.`, score: 20 });

  if (!c.length) {
    if (m.data.transactions.length === 0) return 'Record your first purchase to start tracking your spending.';
    return 'No spending recorded so far this month.';
  }
  return c.sort((a, b) => b.score - a.score)[0].text;
}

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
        : `${rising.category.name} is up ${fmt(rising.diff)} (${Math.round(rising.diffPct!)}%) on ${period}.`,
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
