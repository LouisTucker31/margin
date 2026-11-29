/** Money helpers. Values are integer pence. */

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const gbpWhole = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 0, maximumFractionDigits: 0 });

export function fmt(pence: number): string {
  return gbp.format(pence / 100);
}

/** Compact format: drops pence when the value is a whole number of pounds. */
export function fmtShort(pence: number): string {
  return pence % 100 === 0 ? gbpWhole.format(pence / 100) : gbp.format(pence / 100);
}

/** Parse a user-entered amount (e.g. "£1,234.5") to pence. Returns null when invalid. */
export function parsePounds(input: string): number | null {
  const s = input.trim().replace(/^£/, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
}

export function penceToInput(pence: number): string {
  return (pence / 100).toFixed(2);
}

export function pct(value: number | null, digits = 0): string {
  if (value === null || !isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}
