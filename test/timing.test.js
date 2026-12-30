import assert from 'node:assert/strict';
import test from 'node:test';
import { beginClock, clockAt, reconnect, windowTimes } from '../server/exams/timing.js';
import { attemptState } from '../server/exams/papers.js';

const at = (hour, minute = 0, second = 0) => new Date(Date.UTC(2030, 0, 1, hour, minute, second));
const p = { duration: 60, ...windowTimes(at(8), at(11), 60) };
const attempt = (hour) => ({ ...beginClock(p, at(hour)), startedAt: at(hour), lastSeen: at(hour) });
test('first and last entrants get their own one-hour clock and cannot enter after the cutoff', () => {
  assert.throws(() => attempt(7));
  assert.equal(+attempt(8).deadline, +at(9));
  assert.equal(+attempt(11).deadline, +at(12));
  assert.throws(() => beginClock(p, at(11, 0, 1)));
  assert.equal(attemptState(p, null, at(11, 1)), 'Entry closed');
  assert.equal(attemptState(p, { ...attempt(8), lastSeen: at(8, 59, 55) }, at(9)), 'Auto-submitted');
  assert.equal(attemptState(p, { ...attempt(11), lastSeen: at(11, 10) }, at(11, 10, 1)), 'In progress');
});
test('only missed heartbeats count, with two interruptions and an aggregate cap', () => {
  const a = attempt(8);
  assert.equal(clockAt(p, a, at(8, 0, 14)).credit, 0);
  assert.equal(attemptState(p, a, at(8, 1)), 'Paused');
  const first = reconnect(p, a, at(8, 1), true);
  assert.equal(first.changes.pauseMs, 45000);
  assert.equal(+first.deadline, +at(9, 0, 45));
  const second = reconnect(p, { ...a, ...first.changes }, at(8, 4), true);
  assert.equal(second.changes.pauseMs, 120000);
  assert.equal(+second.deadline, +at(9, 2));
  const done = { ...a, ...second.changes };
  assert.equal(clockAt(p, done, at(8, 10)).credit, 0);
  assert.throws(() => reconnect(p, done, at(9, 2), true));
});
test('focus loss, staff releases and already expired timers cannot grant time', () => {
  const a = attempt(8);
  assert.equal(reconnect(p, a, at(8, 1), false).changes.pauseMs, 0);
  for (const attrs of [
    { released: true },
    { pauseEligible: false },
    { pauseCount: 2 },
    { submittedAt: at(8, 0, 5) },
  ]) {
    assert.equal(clockAt(p, { ...a, ...attrs }, at(8, 1)).credit, 0);
  }
  assert.throws(() => reconnect(p, { ...a, lastSeen: at(8, 59, 50) }, at(9, 1), true));
  assert.throws(() => reconnect(p, a, at(9, 3), true));
  assert.equal(clockAt({ endAt: at(9) }, { lastSeen: at(8) }, at(8, 4)).credit, 0);
});
