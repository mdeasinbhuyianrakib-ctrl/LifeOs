import { fmtNum, type Lang } from './i18n';

export const CURRENCIES = ['SAR', 'BDT', 'USD', 'EUR', 'GBP', 'AED', 'KWD', 'QAR', 'INR', 'PKR', 'MYR', 'TRY'] as const;

const THREE = new Set(['KWD', 'BHD', 'OMR']);
/** Number of decimal places of the currency's minor unit (ISO 4217). */
export const exponent = (c: string) => (THREE.has(c) ? 3 : c === 'JPY' ? 0 : 2);

function normalize(text: string): string {
  const t = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/٫/g, '.');
  return t.includes('.') ? t.replace(/,/g, '') : t.replace(',', '.');
}

/** "12.5" → minor units as an integer (null if invalid or zero). Never uses floats for storage. */
export function toMinor(text: string, cur: string): number | null {
  const s = normalize(text);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * 10 ** exponent(cur));
  return v > 0 ? v : null;
}

export function parseRate(text: string): number | null {
  const s = normalize(text);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = parseFloat(s);
  return v > 0 ? v : null;
}

/** Convert minor units of `from` into minor units of `to` using rate (1 from = rate to). */
export const toBaseMinor = (minor: number, from: string, to: string, rate: number) =>
  Math.round(minor * rate * 10 ** (exponent(to) - exponent(from)));

export function fmtMoney(minor: number, cur: string, lang: Lang): string {
  const e = exponent(cur);
  const a = Math.abs(minor);
  const p = 10 ** e;
  const whole = String(Math.trunc(a / p)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const num = e ? `${whole}.${String(a % p).padStart(e, '0')}` : whole;
  return `${minor < 0 ? '-' : ''}${fmtNum(num, lang)} ${cur}`;
}

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

type TxLike = { type: string; occurred_on: string; category: string | null; base_currency: string | null; base_amount_minor: number | null };

/** Income / expense / balance for one month, in the base currency. */
export function summarize(txs: TxLike[], month: string, baseCur: string) {
  let income = 0;
  let expense = 0;
  for (const x of txs) {
    if (!x.occurred_on.startsWith(month) || x.base_currency !== baseCur || x.base_amount_minor == null) continue;
    if (x.type === 'income') income += x.base_amount_minor;
    else expense += x.base_amount_minor;
  }
  return { income, expense, balance: income - expense };
}

export function spentByCategory(txs: TxLike[], month: string, baseCur: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of txs) {
    if (x.type !== 'expense' || !x.occurred_on.startsWith(month) || x.base_currency !== baseCur || x.base_amount_minor == null) continue;
    const k = x.category ?? 'other';
    out[k] = (out[k] ?? 0) + x.base_amount_minor;
  }
  return out;
}
