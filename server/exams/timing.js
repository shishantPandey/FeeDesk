import { check } from '../validation/fields.js';

// An attempt can recover time only after a missed heartbeat, never from a client clock.
export const heartbeatMs = 10000,
  gapMs = 15000,
  maxPauses = 2;
export function windowTimes(start, lastStartAt, duration) {
  check(Number.isFinite(+start), 'Choose a valid start.');
  const last = new Date(lastStartAt);
  check(Number.isFinite(+last) && last > start, 'Choose a last start after the opening time.');
  const pauseLimitMs = Math.min(120000, duration * 6000);
  const endAt = new Date(+last + duration * 60000 + pauseLimitMs);
  check(Number.isFinite(+endAt), 'Invalid exam window.');
  return { startAt: start, lastStartAt: last, endAt, pauseLimitMs };
}
export function beginClock(p, now) {
  if (!p.lastStartAt) return {};
  check(now >= p.startAt, 'The start window has not opened.', 410);
  check(now <= p.lastStartAt, 'The start window has closed.', 410);
  return {
    deadline: new Date(+now + p.duration * 60000),
    pauseMs: 0,
    pauseCount: 0,
    pauseEligible: true,
  };
}
export function clockAt(p, a, now = new Date()) {
  const base = a.deadline || p.endAt;
  const from = +a.lastSeen + gapMs;
  const canPause =
    a.deadline &&
    !a.submittedAt &&
    !a.released &&
    a.pauseEligible &&
    a.pauseCount < maxPauses &&
    from < +base;
  const budget = canPause ? Math.max(0, p.pauseLimitMs - a.pauseMs) : 0;
  const credit = Math.min(budget, Math.max(0, +now - from));
  const end = new Date(Math.min(+p.endAt, +base + credit));
  return { end, credit, paused: credit > 0 && credit < budget && now < end, expired: now >= end };
}
export function clockPayload(p, a, now = new Date()) {
  const endAt = a.deadline || p.endAt;
  return {
    now: +now,
    endAt,
    heartbeatMs: p.lastStartAt ? heartbeatMs : 20000,
    gapMs,
    lastSeen: a.lastSeen,
    pauseMs: a.pauseMs || 0,
    pauseCount: a.pauseCount || 0,
    remainingPauseMs:
      a.deadline && a.pauseEligible && a.pauseCount < maxPauses ? p.pauseLimitMs - a.pauseMs : 0,
  };
}
export function reconnect(p, a, now, eligible) {
  const clock = clockAt(p, a, now);
  const credit = eligible ? clock.credit : 0;
  const deadline = new Date(Math.min(+p.endAt, +(a.deadline || p.endAt) + credit));
  check(now < deadline, 'Time is up. Your last saved answers are final.', 410);
  const changes = { lastSeen: now };
  if (a.deadline)
    Object.assign(changes, {
      deadline,
      pauseEligible: eligible,
      pauseMs: a.pauseMs + credit,
      pauseCount: a.pauseCount + (credit ? 1 : 0),
    });
  const event = credit
    ? { at: now, kind: 'Network pause · ' + (credit / 1000).toFixed(1) + ' seconds', creditMs: credit }
    : null;
  return { changes, event, deadline };
}
export const clockFields = {
  deadline: 1,
  lastSeen: 1,
  pauseMs: 1,
  pauseCount: 1,
  pauseEligible: 1,
  released: 1,
  submittedAt: 1,
};

// Seal a finished window early once nobody can still start, resume or receive pause credit.
export async function settleWindow(db, p) {
  const now = new Date();
  if (!p?.lastStartAt || p.cancelledAt || now <= p.lastStartAt || now >= p.endAt) return p;
  const active = db.attempts.find({ paperId: p._id, submittedAt: null }, { projection: clockFields });
  for await (const a of active) if (!clockAt(p, a, now).expired) return p;
  await db.papers.updateOne(
    { _id: p._id, rev: p.rev, endAt: p.endAt, cancelledAt: null },
    { $set: { endAt: now } },
  );
  p.endAt = now;
  return p;
}
