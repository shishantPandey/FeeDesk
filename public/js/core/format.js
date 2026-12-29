export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const money = (p) => currency.format((p || 0) / 100).replace(/\.00$/, '');
export const date = (s) =>
  s
    ? new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '—';
export const period = (c) => date(c.start) + ' – ' + date(c.end);
export const initials = (s) =>
  esc(
    (s || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase())
      .join(''),
  );
export const countText = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
