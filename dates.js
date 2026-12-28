// Calendar dates are stored as YYYY-MM-DD in the institute's local timezone.
export const INDIA_TZ = 'Asia/Kolkata';
export function today(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00.000Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s && s >= '1900-01-01';
}
// Always derive from the original joining day, not the previous (possibly clamped) date.
export function monthBoundary(joining, offset) {
  if (!validDate(joining) || !Number.isInteger(offset) || offset < 0)
    throw Error('Invalid calendar input');
  const [year, month, day] = joining.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}
export function periods(joining, through) {
  if (!validDate(joining) || !validDate(through)) throw Error('Invalid calendar date');
  const result = [];
  const months =
    (Number(through.slice(0, 4)) - Number(joining.slice(0, 4))) * 12 +
    Number(through.slice(5, 7)) -
    Number(joining.slice(5, 7));
  for (let i = 0; i <= months; i++) {
    const start = monthBoundary(joining, i);
    if (start > through) break;
    result.push({ start, end: monthBoundary(joining, i + 1) });
  }
  return result;
}
export function feeStatus(cycle, day) {
  if (cycle.paidPaise + (cycle.waivedPaise || 0) >= cycle.amountPaise) return 'Paid';
  return cycle.start > day ? 'Future' : 'Due';
}
export function toPaise(value, { aggregate = false, allowZero = false } = {}) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).trim();
  if (!/^\d{1,11}(?:\.\d{1,2})?$/.test(s) || (!aggregate && s.split('.')[0].length > 7)) return null;
  const [whole, fraction = ''] = s.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return paise > 0 || allowZero ? paise : null;
}
