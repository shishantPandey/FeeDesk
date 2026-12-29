import test from 'node:test';
import assert from 'node:assert/strict';
import { monthBoundary, periods, validDate } from '../server/fees/dates.js';

test('joining day defines independent monthly boundaries', () => {
  assert.deepEqual(periods('2026-01-10', '2026-03-10'), [
    { start: '2026-01-10', end: '2026-02-10' },
    { start: '2026-02-10', end: '2026-03-10' },
    { start: '2026-03-10', end: '2026-04-10' },
  ]);
  assert.equal(validDate('2026-02-29'), false);
  assert.equal(monthBoundary('2026-01-31', 1), '2026-02-28');
  assert.equal(monthBoundary('2026-01-31', 2), '2026-03-31');
});

test('joining dates generate separate cycles for the same batch', () => {
  assert.equal(periods('2026-01-10', '2026-01-10')[0].start, '2026-01-10');
  assert.equal(periods('2026-01-18', '2026-01-18')[0].start, '2026-01-18');
  assert.equal(periods('2026-01-18', '2026-01-18')[0].end, '2026-02-18');
});
