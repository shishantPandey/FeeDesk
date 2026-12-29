import { balance } from '../fees/money.js';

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
