// Store amounts as integer paise. Only convert rupee input at the boundary.
export const balance = (c) => c.amountPaise - c.paidPaise - (c.waivedPaise || 0);
export const sum = (items, value) => items.reduce((n, x) => n + value(x), 0);

export function toPaise(value, { aggregate = false, allowZero = false } = {}) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).trim();
  if (!/^\d{1,11}(?:\.\d{1,2})?$/.test(s) || (!aggregate && s.split('.')[0].length > 7)) return null;
  const [whole, fraction = ''] = s.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return paise > 0 || allowZero ? paise : null;
}
