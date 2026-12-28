import { randomUUID } from 'node:crypto';
import { feeStatus, monthBoundary, toPaise, validDate } from './dates.js';

export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status, expose: true });
}
export function clean(value, max = 120) {
  if (typeof value !== 'string') return '';
  check(value.trim().length <= max, 'Please shorten the text in this field.');
  return value.trim();
}
export const balance = (c) => c.amountPaise - c.paidPaise - (c.waivedPaise || 0);
export const sum = (items, value) => items.reduce((n, x) => n + value(x), 0);
export const byStart = (a, b) => a.start.localeCompare(b.start);
export const batchOf = (student, batches) => batches.get(String(student.batchId));
export const effectiveFee = (s, batch) =>
  s.customFeePaise ?? batch?.monthlyFeePaise ?? s.monthlyFeePaise;
export function customRate(value, batch, existing = null) {
  if (value == null || value === '') return null;
  const fee = toPaise(value, { allowZero: true });
  check(
    fee !== null && (fee <= batch.monthlyFeePaise || fee === existing),
    'Enter a custom fee between zero and the batch fee.',
  );
  return fee;
}

function periodIndex(joining, day) {
  const diff =
    (Number(day.slice(0, 4)) - Number(joining.slice(0, 4))) * 12 +
    Number(day.slice(5, 7)) -
    Number(joining.slice(5, 7));
  return diff < 0 ? -1 : diff - Number(monthBoundary(joining, diff) > day);
}
function feeAt(s, batch, start) {
  if (!batch?.feeHistory?.length) return batch?.monthlyFeePaise ?? s.monthlyFeePaise;
  return batch.feeHistory.findLast((x) => x.effectiveAt <= start)?.monthlyFeePaise ?? s.monthlyFeePaise;
}
function newCycle(s, batch, index) {
  const start = monthBoundary(s.joiningDate, index);
  const batchFeePaise = feeAt(s, batch, start);
  return {
    start,
    end: monthBoundary(s.joiningDate, index + 1),
    batchId: s.batchId,
    batch: batch?.name || s.batch,
    batchFeePaise,
    amountPaise: s.customFeePaise ?? batchFeePaise,
    paidPaise: 0,
    waivedPaise: 0,
  };
}

export function initialize(s) {
  Object.assign(s, {
    rev: 0,
    ledger: [],
    payments: [],
    waivers: [],
    transfers: [],
    requests: [],
    customFeePaise: s.customFeePaise ?? null,
  });
  return s;
}

// nextDue tracks calendar progression independently of any non-contiguous advances.
export function accrue(s, batch, day) {
  const through = s.archivedAt && s.archivedAt < day ? s.archivedAt : day;
  const last = periodIndex(s.joiningDate, through);
  const first = s.nextDue ? periodIndex(s.joiningDate, s.nextDue) : 0;
  const existing = new Set(s.ledger.map((c) => c.start));
  for (let i = first; i <= last; i++) {
    if (!existing.has(monthBoundary(s.joiningDate, i))) s.ledger.push(newCycle(s, batch, i));
  }
  s.ledger.sort(byStart);
  s.nextDue = s.archivedAt ? null : monthBoundary(s.joiningDate, last + 1);
}

export function upcoming(s, batch, day, months = 12) {
  if (s.archivedAt) return [];
  const first = periodIndex(s.joiningDate, day) + 1;
  const locked = new Set(s.ledger.map((c) => c.start));
  return Array.from({ length: months }, (_, i) => newCycle(s, batch, first + i)).filter(
    (c) => !locked.has(c.start),
  );
}
export function viewCycle(s, c, day) {
  const cancelled = !!s.archivedAt && c.start > s.archivedAt;
  return {
    ...c,
    status: cancelled ? 'Cancelled' : feeStatus(c, day),
    balancePaise: cancelled ? 0 : balance(c),
    studentId: s._id,
    rollNumber:
      String(c.batchId) === String(s.batchId)
        ? s.rollNumber
        : s.transfers.find((t) => String(t.fromId) === String(c.batchId))?.fromRollNumber,
  };
}
export function transfer(s, from, to, keepCustom, day, nextNumber) {
  check(!s.archivedAt, 'Archived students cannot transfer.');
  check(String(to._id) !== String(s.batchId), 'Select another batch.');
  s.transfers.push({
    date: day,
    fromId: s.batchId,
    fromRollNumber: s.rollNumber,
    from: from?.name || s.batch,
    toId: to._id,
    to: to.name,
    previousFeePaise: effectiveFee(s, from),
    previousCustomPaise: s.customFeePaise,
  });
  s.rollNumber =
    s.transfers.find((t) => String(t.fromId) === String(to._id))?.fromRollNumber ?? nextNumber;
  s.batchId = to._id;
  s.batch = to.name;
  if (!keepCustom) s.customFeePaise = null;
}

function methodOf(value) {
  check(['Cash', 'UPI', 'Bank transfer', 'Card', 'Other'].includes(value), 'Choose a payment method.');
  return value;
}
function reasonOf(value) {
  return clean(value, 200);
}
function amountOf(value, allowZero = false) {
  const amount = toPaise(value, { aggregate: true, allowZero });
  check(amount !== null, 'Enter a valid amount with up to two decimal places.');
  return amount;
}
function allocate(cycles, amountPaise, available) {
  const splits = [];
  for (const c of cycles) {
    if (!amountPaise) break;
    const part = Math.min(amountPaise, available(c));
    if (part > 0) splits.push({ start: c.start, amountPaise: part });
    amountPaise -= part;
  }
  check(!amountPaise, 'The amount exceeds the available balance. Check the selected periods.', 409);
  return splits;
}

export function collect(s, batch, body, day, actor) {
  const { starts } = body;
  const amountPaise = amountOf(body.amount);
  const method = methodOf(body.method),
    note = clean(body.note, 200);
  const all = new Map([...s.ledger, ...upcoming(s, batch, day, 120)].map((c) => [c.start, c]));
  const payable = (c) => c && balance(c) > 0 && (!s.archivedAt || c.start <= s.archivedAt);
  let selected;
  if (body.mode === 'automatic') {
    check(starts === undefined, 'Automatic payments cannot include selected periods.');
    check(
      body.ratePaise === effectiveFee(s, batch),
      'The monthly fee changed. Reopen the collection form.',
      409,
    );
    selected = [...all.values()].filter(payable);
    check(amountPaise <= sum(selected, balance), 'The amount exceeds the available dues and advances.');
  } else {
    check(
      (body.mode === undefined || body.mode === 'manual') &&
        Array.isArray(starts) &&
        starts.length &&
        starts.every(validDate) &&
        new Set(starts).size === starts.length,
      'Select one or more different fee periods.',
    );
    selected = starts.map((start) => all.get(start));
    check(selected.every(payable), 'One of these periods is unavailable. Reopen the student.', 409);
    check(
      body.totalPaise === sum(selected, balance),
      'Balances or rates have changed. Reopen the collection form.',
      409,
    );
  }
  const splits = allocate(selected.sort(byStart), amountPaise, balance);
  const stored = new Set(s.ledger.map((c) => c.start));
  for (const part of splits) {
    const c = all.get(part.start);
    if (!stored.has(c.start)) s.ledger.push(c);
    c.paidPaise += part.amountPaise;
  }
  s.ledger.sort(byStart);
  s.payments.push({
    actor,
    id: randomUUID(),
    date: day,
    at: new Date(),
    amountPaise,
    method,
    note,
    splits,
    corrections: [],
    refunds: [],
  });
}

export function waive(s, body, day, actor) {
  const c = s.ledger.find((c) => c.start === body.start);
  const amountPaise = amountOf(body.amount),
    reason = reasonOf(body.reason);
  check(
    c && c.start <= day && (!s.archivedAt || c.start <= s.archivedAt) && amountPaise <= balance(c),
    'You can only waive the amount due for a period that has started.',
  );
  c.waivedPaise += amountPaise;
  s.waivers.push({ actor, start: c.start, amountPaise, reason, date: day, at: new Date() });
}
export const refunded = (p) => sum(p.refunds, (r) => r.amountPaise);
export function adjust(s, kind, body, day, actor) {
  const p = s.payments.find((p) => p.id === body.paymentId);
  check(p, 'Payment not found.', 404);
  const amountPaise = amountOf(body.amount, kind === 'correct'),
    reason = reasonOf(body.reason),
    method = methodOf(body.method);
  const ledger = new Map(s.ledger.map((c) => [c.start, c]));
  const returned = new Map();
  for (const r of p.refunds)
    for (const part of r.splits)
      returned.set(part.start, (returned.get(part.start) || 0) + part.amountPaise);
  const entry = { actor, amountPaise, reason, method, date: day, at: new Date() };
  if (kind === 'refund') {
    // Return money from the latest allocation first, leaving older dues settled.
    const splits = allocate(
      [...p.splits].reverse(),
      amountPaise,
      (x) => x.amountPaise - (returned.get(x.start) || 0),
    );
    for (const part of splits) ledger.get(part.start).paidPaise -= part.amountPaise;
    p.refunds.push({ ...entry, splits });
    return;
  }
  check(amountPaise >= refunded(p), 'The corrected total cannot be less than money already refunded.');
  check(
    amountPaise !== p.amountPaise || method !== p.method,
    'Change the amount or method before saving.',
  );
  // Rebuild the payment across its original periods, retaining any refunds.
  const rows = p.splits.map((part) => {
    const c = ledger.get(part.start);
    const minimum = returned.get(part.start) || 0;
    const capacity = s.archivedAt && c.start > s.archivedAt ? 0 : balance(c);
    // A later refund may reopen the bill. The corrected original charge
    // must still fit within the period's original face value.
    return {
      start: part.start,
      minimum,
      capacity: Math.min(c.amountPaise, capacity + part.amountPaise) - minimum,
    };
  });
  const alloc = allocate(rows, amountPaise - refunded(p), (row) => row.capacity);
  const splits =
    amountPaise === p.amountPaise
      ? p.splits
      : rows.map((row) => ({
          start: row.start,
          amountPaise: row.minimum + (alloc.find((x) => x.start === row.start)?.amountPaise || 0),
        }));
  for (let i = 0; i < splits.length; i++)
    ledger.get(splits[i].start).paidPaise += splits[i].amountPaise - p.splits[i].amountPaise;
  p.corrections.push({
    ...entry,
    previousPaise: p.amountPaise,
    previousMethod: p.method,
    previousSplits: p.splits,
  });
  Object.assign(p, { amountPaise, method, splits });
}
