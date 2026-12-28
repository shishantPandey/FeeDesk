import test from 'node:test';
import assert from 'node:assert/strict';
import { monthBoundary, periods, feeStatus, toPaise, validDate } from '../dates.js';

test('joining day defines independent monthly boundaries', () => {
  assert.deepEqual(periods('2026-01-10','2026-03-10'),[
    {start:'2026-01-10',end:'2026-02-10'},
    {start:'2026-02-10',end:'2026-03-10'},
    {start:'2026-03-10',end:'2026-04-10'}
  ]);
  assert.equal(monthBoundary('2026-01-31',1),'2026-02-28');
  assert.equal(monthBoundary('2026-01-31',2),'2026-03-31');
});

test('joining dates generate separate cycles for the same batch', () => {
  assert.equal(periods('2026-01-10','2026-01-10')[0].start,'2026-01-10');
  assert.equal(periods('2026-01-18','2026-01-18')[0].start,'2026-01-18');
  assert.equal(periods('2026-01-18','2026-01-18')[0].end,'2026-02-18');
});

test('currency converts rupees to integer paise', () => {
  assert.equal(toPaise('2500'),250000);
  assert.equal(toPaise('2500.50'),250050);
  assert.equal(toPaise('0'),null);
  assert.equal(validDate('2026-02-29'),false);
});

test('unpaid balances stay due from the first day, including partial payments', () => {
  assert.equal(feeStatus({paidPaise:250000,amountPaise:250000,start:'2026-01-10'},'2026-01-20'),'Paid');
  assert.equal(feeStatus({paidPaise:0,amountPaise:250000,start:'2026-01-10'},'2026-01-10'),'Due');
  assert.equal(feeStatus({paidPaise:0,amountPaise:250000,start:'2026-01-10'},'2026-01-11'),'Due');
  const partial = {paidPaise:100000,amountPaise:250000,start:'2026-01-10'};
  assert.equal(feeStatus(partial,'2026-01-09'),'Future');
  assert.equal(feeStatus(partial,'2026-04-10'),'Due');
  assert.equal(feeStatus({...partial,waivedPaise:150000},'2026-04-10'),'Paid');
});
