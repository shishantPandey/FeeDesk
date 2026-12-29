import { batchOf, effectiveFee, viewCycle } from '../fees/ledger.js';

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
