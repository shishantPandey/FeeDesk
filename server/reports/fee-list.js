import { sum } from '../fees/money.js';

function feeTotals(rows) {
  return {
    total: sum(rows, (c) => (c.status === 'Due' ? c.balancePaise : 0)),
    billed: sum(rows, (c) => c.amountPaise),
    paid: sum(rows, (c) => c.paidPaise),
    waived: sum(rows, (c) => c.waivedPaise || 0),
  };
}

export function feePage(snapshot, query) {
  const { data, fees } = snapshot;
  const q = String(query.q || '')
      .trim()
      .toLowerCase(),
    filter = ['All', 'Paid'].includes(query.filter) ? query.filter : 'Due';
  const matches = new Set(
    data.students
      .filter((s) => [s.name, s.studentCode, s.phone, s.batch].join(' ').toLowerCase().includes(q))
      .map((s) => String(s._id)),
  );
  const rollNumber = query.rollNumber ? Number(query.rollNumber) : null;
  const rows = fees.filter(
    (c) =>
      (!query.batchId || String(c.batchId) === query.batchId) &&
      (rollNumber === null || c.rollNumber === rollNumber) &&
      (matches.has(String(c.studentId)) || (c.batch || '').toLowerCase().includes(q)) &&
      (filter === 'All' || c.status === filter),
  );
  if (filter === 'Paid') rows.reverse();
  if (query.batchId) rows.sort((a, b) => a.rollNumber - b.rollNumber);
  // Group after filtering but before pagination so one student never spans pages.
  const grouped = query.group === 'student';
  const overview = grouped && filter === 'Due' && query.view === 'overview';
  const items = grouped
    ? Array.from(
        Map.groupBy(rows, (c) => String(c.studentId)),
        ([studentId, periods]) => ({
          studentId,
          periods,
          ...feeTotals(periods),
        }),
      )
    : rows;
  if (overview) items.sort((a, b) => b.total - a.total);
  const pageSize = overview ? 6 : 25;
  const page = Math.min(
    Math.max(1, parseInt(query.page, 10) || 1),
    Math.ceil(items.length / pageSize) || 1,
  );
  return {
    page,
    pageSize,
    count: items.length,
    ...feeTotals(rows),
    rows: items.slice(pageSize * (page - 1), pageSize * page),
  };
}
