import { check } from '../validation/fields.js';
import { monthBoundary } from './dates.js';
import { balance, toPaise } from './money.js';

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

export function feeStatus(cycle, day) {
  if (cycle.paidPaise + (cycle.waivedPaise || 0) >= cycle.amountPaise) return 'Paid';
  return cycle.start > day ? 'Future' : 'Due';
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
