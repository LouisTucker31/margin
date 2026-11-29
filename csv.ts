/** CSV import/export using the fixed structure: Date,Amount,Category */
import type { Category, Transaction } from './types';
import { isValidISO, isoDate } from './dates';
import { parsePounds } from './money';

export const CSV_HEADER = 'Date,Amount,Category';

export const CSV_TEMPLATE = `${CSV_HEADER}\n2026-11-25,4.50,Coffee\n2026-11-25,45.00,Fuel\n2026-11-26,12.99,Shopping\n2026-11-28,25.00,Takeaways\n`;

/** RFC 4180-style parser supporting quoted fields, escaped quotes, CRLF and a UTF-8 BOM. */
export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Accept ISO (YYYY-MM-DD) and unambiguous UK formats (DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, 25 Nov 2026). */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let iso: string | null = null;
  let mt: RegExpMatchArray | null;
  if ((mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) iso = isoDate(+mt[1], +mt[2], +mt[3]);
  else if ((mt = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) iso = isoDate(+mt[3], +mt[2], +mt[1]);
  else if ((mt = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})$/))) {
    const mi = MONTHS.indexOf(mt[2].slice(0, 3).toLowerCase());
    if (mi >= 0) iso = isoDate(+mt[3], mi + 1, +mt[1]);
  }
  return iso && isValidISO(iso) ? iso : null;
}

export interface ParsedRow {
  line: number;
  raw: string[];
  date: string | null;
  amount: number | null;
  category: string;
  errors: string[];
}

export function parseImport(text: string): { rows: ParsedRow[]; error: string | null } {
  const table = parseCSV(text);
  if (!table.length) return { rows: [], error: 'The file is empty.' };
  let start = 0;
  const head = table[0].map((h) => h.trim().toLowerCase());
  if (head[0] === 'date') {
    if (head.join(',') !== 'date,amount,category') return { rows: [], error: `The header must be exactly “${CSV_HEADER}”.` };
    start = 1;
  }
  const rows = table.slice(start).map((raw, i): ParsedRow => {
    const errors: string[] = [];
    if (raw.length !== 3) errors.push(`Expected 3 columns, found ${raw.length}`);
    const date = parseDate(raw[0] ?? '');
    if (!date) errors.push('Invalid date');
    const amount = parsePounds(raw[1] ?? '');
    if (amount === null) errors.push('Invalid amount');
    else if (amount <= 0) errors.push('Amount must be greater than £0');
    const category = (raw[2] ?? '').trim();
    if (!category) errors.push('Missing category');
    return { line: i + start + 1, raw, date, amount: amount !== null && amount > 0 ? amount : null, category, errors };
  });
  if (!rows.length) return { rows, error: 'The file contains no expenditure rows.' };
  return { rows, error: null };
}

const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function buildExport(txns: Transaction[], cats: Map<string, Category>): string {
  const lines = [...txns]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((t) => [t.date, (t.amount / 100).toFixed(2), esc(cats.get(t.categoryId)?.name ?? 'Other')].join(','));
  return [CSV_HEADER, ...lines].join('\n') + '\n';
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
