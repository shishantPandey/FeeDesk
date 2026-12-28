import { balance, batchOf, effectiveFee, sum, viewCycle } from './ledger.js';

function bucket(list, key) {
  if (!list.has(key)) list.set(key, { name: key, collected: 0, refunded: 0 });
  return list.get(key);
}
const values = (map) => Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
export function report(students, day, from, to) {
  const inRange = (date) => date >= from && date <= to;
  let collected = 0,
    refunded = 0,
    discount = 0,
    waived = 0,
    due = 0;
  const batches = new Map(),
    methods = new Map(),
    dates = new Map();
  for (const s of students) {
    const cycles = new Map(s.ledger.map((c) => [c.start, c]));
    for (const c of s.ledger) {
      if (c.start > day || (s.archivedAt && c.start > s.archivedAt)) continue;
      due += balance(c);
      if (inRange(c.start)) discount += Math.max(0, c.batchFeePaise - c.amountPaise);
    }
    for (const w of s.waivers) if (inRange(w.date)) waived += w.amountPaise;
    function post(entry, field) {
      if (!inRange(entry.date) || !entry.amountPaise) return;
      bucket(dates, entry.date)[field] += entry.amountPaise;
      bucket(methods, entry.method)[field] += entry.amountPaise;
      for (const part of entry.splits) {
        if (part.amountPaise)
          bucket(batches, cycles.get(part.start).batch || 'Unassigned')[field] += part.amountPaise;
      }
      if (field === 'collected') collected += entry.amountPaise;
      else refunded += entry.amountPaise;
    }
    for (const payment of s.payments) {
      post(payment, 'collected');
      for (const refund of payment.refunds) post(refund, 'refunded');
    }
  }
  return {
    from,
    to,
    collected,
    refunded,
    net: collected - refunded,
    discount,
    waived,
    due,
    batches: values(batches),
    methods: values(methods),
    dates: values(dates).reverse(),
  };
}
// Preserve the event as entered. A correction revises accounting totals but
// must not rewrite an earlier operator's actions in the activity list.
export function feeActivity(students, { from, to, staff, kind, page }) {
  const people = new Map(),
    rows = [];
  for (const student of students) {
    function record(action, event, paymentId, amounts = event) {
      if (event.date < from || event.date > to) return;
      const id = event.actor?.id || 'unknown';
      const time = event.at?.getTime?.() || 0;
      if (!people.has(id) || people.get(id).time < time)
        people.set(id, { id, time, actor: event.actor });
      if ((staff && staff !== id) || (kind && kind !== action)) return;
      rows.push({
        action,
        studentId: student._id,
        student: student.name,
        code: student.studentCode,
        paymentId,
        actor: event.actor,
        date: event.date,
        at: event.at,
        amountPaise: amounts.amountPaise,
        method: amounts.method,
        previousPaise: event.previousPaise,
        previousMethod: event.previousMethod,
        note: event.reason || event.note,
        start: event.start,
        splits: amounts.splits,
      });
    }
    for (const w of student.waivers) record('waive', w);
    for (const p of student.payments) {
      const first = p.corrections[0];
      record(
        'collect',
        p,
        p.id,
        first
          ? {
              amountPaise: first.previousPaise,
              method: first.previousMethod,
              splits: first.previousSplits,
            }
          : p,
      );
      for (const r of p.refunds) record('refund', r, p.id);
      for (const [i, c] of p.corrections.entries()) {
        const next = p.corrections[i + 1];
        record('correct', c, p.id, { ...c, splits: next ? next.previousSplits : p.splits });
      }
    }
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  const pageSize = 15,
    count = rows.length;
  page = Math.min(Math.max(parseInt(page, 10) || 1, 1), Math.ceil(count / pageSize) || 1);
  return {
    people: [...people.values()],
    page,
    pageSize,
    count,
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
  };
}
export function profile(s, batches) {
  const batch = batchOf(s, batches);
  const {
    _id,
    studentCode,
    rollNumber,
    name,
    guardian,
    phone,
    joiningDate,
    archivedAt,
    batchId,
    customFeePaise,
    rev,
  } = s;
  return {
    _id,
    studentCode,
    rollNumber,
    name,
    guardian,
    phone,
    joiningDate,
    archivedAt,
    batchId,
    customFeePaise,
    rev,
    batch: batch?.name || s.batch,
    batchFeePaise: batch?.monthlyFeePaise ?? s.monthlyFeePaise,
    monthlyFeePaise: effectiveFee(s, batch),
  };
}
export function summary(students, batches, teachers, day) {
  const fees = [],
    recent = [],
    profiles = [],
    counts = new Map(),
    used = new Set();
  let active = 0,
    owing = 0,
    due = 0,
    net = 0;
  const thisMonth = (date) => date.slice(0, 7) === day.slice(0, 7);
  for (const s of students) {
    const key = String(s.batchId);
    used.add(key);
    for (const t of s.transfers) used.add(String(t.fromId));
    if (!s.archivedAt) {
      active++;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const p = profile(s, batches);
    let total = 0;
    for (const c of s.ledger) {
      const row = viewCycle(s, c, day);
      if (row.status === 'Cancelled') continue;
      fees.push(row);
      if (row.status === 'Due') total += row.balancePaise;
    }
    profiles.push({ ...p, total });
    due += total;
    if (total > 0) owing++;
    for (const payment of s.payments) {
      if (thisMonth(payment.date)) net += payment.amountPaise;
      for (const r of payment.refunds) if (thisMonth(r.date)) net -= r.amountPaise;
      if (payment.amountPaise) {
        recent.push({
          studentId: s._id,
          actor: payment.actor,
          at: payment.at,
          date: payment.date,
          amountPaise: payment.amountPaise,
          method: payment.method,
        });
        recent.sort((a, b) => new Date(b.at) - new Date(a.at));
        if (recent.length > 5) recent.pop();
      }
    }
  }
  fees.sort((a, b) => a.start.localeCompare(b.start));
  const batchList = Array.from(batches.values()).map((b) => ({
    _id: b._id,
    name: b.name,
    batchClass: b.batchClass,
    monthlyFeePaise: b.monthlyFeePaise,
    activeStudentCount: counts.get(String(b._id)) || 0,
    hasHistory: used.has(String(b._id)),
  }));
  return {
    fees,
    data: {
      today: day,
      students: profiles,
      batches: batchList,
      teachers,
      recent,
      metrics: { active, owing, due, net },
    },
  };
}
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
