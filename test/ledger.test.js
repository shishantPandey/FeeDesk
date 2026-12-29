import test from 'node:test';
import assert from 'node:assert/strict';
import { today, periods, monthBoundary } from '../server/fees/dates.js';
import { balance } from '../server/fees/money.js';
import { accrue, initialize, transfer, customRate, feeStatus, upcoming } from '../server/fees/ledger.js';
import { collect, waive, adjust } from '../server/fees/payments.js';
import { report } from '../server/reports/financial.js';
import { summary } from '../server/reports/overview.js';
import { feePage } from '../server/reports/fee-list.js';

const batch = {
  _id: 'a',
  name: 'Morning',
  monthlyFeePaise: 250000,
  feeHistory: [{ effectiveAt: '1900-01-01', monthlyFeePaise: 250000 }],
};
const next = {
  _id: 'b',
  name: 'Evening',
  monthlyFeePaise: 300000,
  feeHistory: [{ effectiveAt: '1900-01-01', monthlyFeePaise: 300000 }],
};
const batches = new Map([
  ['a', batch],
  ['b', next],
]);
function admit(joiningDate = '2024-01-31', customFeePaise = 200000) {
  const s = initialize({
    _id: 's',
    name: 'A',
    batchId: 'a',
    batch: batch.name,
    monthlyFeePaise: 250000,
    joiningDate,
    customFeePaise,
  });
  accrue(s, batch, joiningDate);
  return s;
}
const payment = {
  amount: '5000',
  method: 'UPI',
  starts: ['2024-03-31', '2024-01-31', '2024-02-29'],
  totalPaise: 600000,
};

test('date calculations keep the original day across leap years and the old 600-month limit', () => {
  assert.equal(monthBoundary('2024-01-31', 1), '2024-02-29');
  assert.equal(monthBoundary('2024-01-31', 2), '2024-03-31');
  assert.equal(today(new Date('2026-12-31T18:29:59Z')), '2026-12-31');
  assert.equal(today(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
  assert.equal(periods('1977-01-01', '2027-01-01').length, 601);
  const s = admit('1977-01-01');
  accrue(s, batch, '2027-01-01');
  assert.equal(s.ledger.length, 601);
  assert.equal(s.nextDue, '2027-02-01');
  const view = summary([s], batches, [], '2027-01-01');
  assert.equal(feePage(view, { page: '2' }).rows.length, 25);
  assert.equal(feePage(view, { page: '29' }).rows.length, 1);
  const dues = feePage(view, { filter: 'Due' });
  assert.equal(dues.count, 601);
  assert.equal(dues.total, 601 * 200000);
  assert.equal(view.data.metrics.owing, 1);
});
test('unpaid balances stay due from the first day, including partial payments', () => {
  assert.equal(
    feeStatus({ paidPaise: 250000, amountPaise: 250000, start: '2026-01-10' }, '2026-01-20'),
    'Paid',
  );
  assert.equal(
    feeStatus({ paidPaise: 0, amountPaise: 250000, start: '2026-01-10' }, '2026-01-10'),
    'Due',
  );
  assert.equal(
    feeStatus({ paidPaise: 0, amountPaise: 250000, start: '2026-01-10' }, '2026-01-11'),
    'Due',
  );
  const partial = { paidPaise: 100000, amountPaise: 250000, start: '2026-01-10' };
  assert.equal(feeStatus(partial, '2026-01-09'), 'Future');
  assert.equal(feeStatus(partial, '2026-04-10'), 'Due');
  assert.equal(feeStatus({ ...partial, waivedPaise: 150000 }, '2026-04-10'), 'Paid');
});

test('recurring discount validation', () => {
  assert.equal(customRate('0', batch), 0);
  assert.equal(customRate(null, batch), null);
  for (const value of ['-10', '0.001', '2500.01', '1e3', 'abc', {}])
    assert.throws(() => customRate(value, batch));
});
test('oldest first across partial advances, no early dues and no duplicates at rollover', () => {
  const s = admit();
  collect(s, batch, payment, '2024-01-31');
  assert.deepEqual(
    s.ledger.map((c) => c.paidPaise),
    [200000, 200000, 100000],
  );
  assert.equal(report([s], '2024-01-31', '2024-01-01', '2024-01-31').due, 0);
  const before = summary([s], batches, [], '2024-03-30');
  assert.equal(feePage(before, { filter: 'All' }).count, 3);
  assert.equal(feePage(before, { filter: 'Paid' }).count, 2);
  assert.equal(feePage(before, { filter: 'Due' }).count, 0);
  assert.equal(before.data.metrics.owing, 0);
  assert.equal(upcoming(s, batch, '2024-01-31')[0].start, '2024-04-30');
  accrue(s, batch, '2024-03-31');
  assert.equal(s.ledger.length, 3);
  assert.equal(report([s], '2024-03-31', '2024-03-01', '2024-03-31').due, 100000);
  assert.equal(feePage(summary([s], batches, [], '2024-03-31'), { filter: 'Due' }).total, 100000);
});
test('old, partial and current dues agree across the dashboard, fees and reports', () => {
  const day = '2026-04-10';
  const s = admit('2026-01-10');
  accrue(s, batch, day);
  collect(s, batch, { mode: 'automatic', amount: 3000, ratePaise: 200000, method: 'Cash' }, day);
  const view = summary([s], batches, [], day);
  const dues = feePage(view, { filter: 'Due' });
  assert.deepEqual(
    dues.rows.map((c) => c.balancePaise),
    [100000, 200000, 200000],
  );
  assert.equal(dues.total, 500000);
  assert.equal(feePage(view, { filter: 'Paid' }).count, 1);
  assert.equal(feePage(view, { filter: 'All' }).total, 500000);
  assert.equal(view.data.students[0].total, 500000);
  assert.deepEqual(view.data.metrics, { active: 1, owing: 1, due: 500000, net: 300000 });
  assert.equal(report([s], day, day, day).due, 500000);
});
test('reject invalid periods, stale quotes and overpayments before applying any allocation', () => {
  const s = admit();
  for (const invalid of [
    { amount: '6000.01' },
    { totalPaise: 500000 },
    { starts: ['2024-01-31', '2024-01-31'] },
    { starts: ['2024-02-02'] },
    { amount: '0' },
  ]) {
    assert.throws(() => collect(s, batch, { ...payment, ...invalid }, '2024-01-31'));
  }
  assert.equal(s.ledger.length, 1);
  assert.equal(s.ledger[0].paidPaise, 0);
  assert.equal(s.payments.length, 0);
});
test('custom rate survives batch increases and transfer. Removing it affects only unbilled months', () => {
  const s = admit();
  const changed = {
    ...batch,
    monthlyFeePaise: 275000,
    feeHistory: [...batch.feeHistory, { effectiveAt: '2024-02-01', monthlyFeePaise: 275000 }],
  };
  accrue(s, changed, '2024-02-29');
  assert.equal(s.ledger[1].amountPaise, 200000);
  assert.equal(s.ledger[1].batchFeePaise, 275000);
  collect(s, changed, { ...payment, amount: 6000 }, '2024-02-29');
  transfer(s, changed, next, true, '2024-03-01');
  accrue(s, next, '2024-04-30');
  s.customFeePaise = null;
  accrue(s, next, '2024-05-31');
  assert.deepEqual(
    s.ledger.map((c) => c.amountPaise),
    [200000, 200000, 200000, 200000, 300000],
  );
  assert.deepEqual(
    s.ledger.map((c) => c.batchId),
    ['a', 'a', 'a', 'b', 'b'],
  );
  const view = summary([s], batches, [], '2024-05-31').data;
  assert.equal(view.students[0].monthlyFeePaise, 300000);
  assert.deepEqual(
    view.batches.map((b) => b.activeStudentCount),
    [0, 1],
  );
  assert.equal(view.batches[0].hasHistory, true);
  assert.equal(report([s], '2024-05-31', '2024-01-01', '2024-05-31').batches[0].name, 'Morning');
});
test('correction keeps original history, refunds reopen latest months, waivers and reports reconcile', () => {
  const s = admit();
  accrue(s, batch, '2024-03-31');
  collect(s, batch, payment, '2024-03-31');
  const p = s.payments[0],
    args = { paymentId: p.id, method: 'Cash', reason: 'Recount' };
  adjust(s, 'correct', { ...args, amount: '4800.50' }, '2024-04-01');
  assert.equal(p.corrections[0].previousPaise, 500000);
  assert.equal(p.corrections[0].previousMethod, 'UPI');
  adjust(s, 'refund', { ...args, amount: '1000.50' }, '2024-04-01');
  assert.deepEqual(s.ledger.map(balance), [0, 20000, 200000]);
  assert.throws(() => adjust(s, 'refund', { ...args, amount: 3801 }, '2024-04-01'));
  assert.throws(() => adjust(s, 'correct', { ...args, amount: 500 }, '2024-04-01'));
  assert.throws(() => waive(s, { start: '2024-02-29', amount: 201, reason: 'Test' }, '2024-04-01'));
  waive(s, { start: '2024-02-29', amount: 200, reason: 'Concession' }, '2024-04-01');
  assert.throws(() => adjust(s, 'correct', { ...args, amount: 6100 }, '2024-04-01'));
  const march = report([s], '2024-04-01', '2024-03-01', '2024-03-31');
  const april = report([s], '2024-04-01', '2024-04-01', '2024-04-30');
  assert.equal(march.collected, 480050);
  assert.equal(march.methods[0].name, 'Cash');
  assert.equal(march.discount, 50000);
  assert.equal(april.net, -100050);
  assert.equal(april.waived, 20000);
  assert.equal(april.due, 200000);
  const after = summary([s], batches, [], '2024-04-01');
  assert.equal(after.data.metrics.net, april.net);
  assert.equal(feePage(after, { filter: 'Paid' }).count, 2);
  assert.equal(feePage(after, { filter: 'Due' }).total, april.due);
  assert.equal(march.net + april.net, 380000);
});
test('archive cancels future balances while retaining the ability to return advances', () => {
  const s = admit();
  collect(s, batch, payment, '2024-01-31');
  s.archivedAt = '2024-02-01';
  accrue(s, batch, '2024-06-01');
  assert.equal(s.nextDue, null);
  assert.deepEqual(upcoming(s, batch, '2024-06-01'), []);
  assert.throws(() =>
    collect(
      s,
      batch,
      { ...payment, amount: 1000, totalPaise: 100000, starts: ['2024-03-31'] },
      '2024-06-01',
    ),
  );
  adjust(
    s,
    'refund',
    { paymentId: s.payments[0].id, amount: 3000, method: 'UPI', reason: 'Left' },
    '2024-06-01',
  );
  assert.equal(summary([s], batches, [], '2024-06-01').data.metrics.due, 0);
  assert.equal(report([s], '2024-06-01', '2024-01-01', '2024-06-01').net, 200000);
});

test('amount only settles oldest dues after waivers, skips paid months and books only the remaining advance', () => {
  const s = admit();
  const day = '2024-03-31';
  accrue(s, batch, day);
  waive(s, { start: '2024-01-31', amount: 500, reason: 'Concession' }, day);
  collect(s, batch, { method: 'Cash', amount: 2000, starts: ['2024-02-29'], totalPaise: 200000 }, day);
  const payment = { mode: 'automatic', method: 'UPI', amount: '3750.50', ratePaise: 200000 };
  collect(s, batch, payment, day);
  assert.deepEqual(s.payments.at(-1).splits, [
    { start: '2024-01-31', amountPaise: 150000 },
    { start: '2024-03-31', amountPaise: 200000 },
    { start: '2024-04-30', amountPaise: 25050 },
  ]);
  assert.equal(s.ledger.length, 4);
  assert.equal(summary([s], batches, [], day).data.metrics.due, 0);
  collect(s, batch, { ...payment, amount: '1800' }, day);
  assert.deepEqual(s.payments.at(-1).splits, [
    { start: '2024-04-30', amountPaise: 174950 },
    { start: '2024-05-31', amountPaise: 5050 },
  ]);
});
test('automatic payments cannot exceed a closed ledger or a zero fee, mix modes, or use a stale rate', () => {
  const s = admit();
  const pay = { mode: 'automatic', amount: '2000.01', method: 'Cash', ratePaise: 200000 };
  const day = s.joiningDate;
  assert.throws(() => collect(s, batch, { ...pay, ratePaise: 150000 }, day));
  assert.throws(() => collect(s, batch, { ...pay, starts: [day] }, day));
  assert.throws(() => collect(s, batch, { ...pay, amount: '9999999' }, day));
  s.archivedAt = day;
  assert.throws(() => collect(s, batch, pay, day));
  assert.equal(s.payments.length, 0);
  collect(s, batch, { ...pay, amount: 2000 }, day);
  assert.equal(s.ledger.length, 1);
  assert.throws(() => collect(admit(day, 0), batch, { ...pay, ratePaise: 0 }, day));
});
