import test from 'node:test';
import assert from 'node:assert/strict';
import { toPaise } from '../server/fees/money.js';

test('currency converts rupees to integer paise', () => {
  assert.equal(toPaise('2500'), 250000);
  assert.equal(toPaise('2500.50'), 250050);
  assert.equal(toPaise('0'), null);
  assert.equal(toPaise('19999999.99', { aggregate: true }), 1999999999);
  assert.equal(toPaise('19999999.99'), null);
});
