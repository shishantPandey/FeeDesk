import { viewCycle } from '../fees/ledger.js';
import { balance, sum } from '../fees/money.js';
import { profile } from './overview.js';
import { check } from '../validation/fields.js';

function activity(s) {
  const events = [
    { date: s.joiningDate, kind: 'Joined' },
    ...s.transfers.map((t) => ({ date: t.date, from: t.from, to: t.to, kind: 'Transfer' })),
    ...s.waivers.map((w) => ({ ...w, kind: 'Waiver' })),
  ];
  if (s.archivedAt) events.push({ date: s.archivedAt, kind: 'Archived' });
  for (const p of s.payments) {
    events.push({
      date: p.date,
      at: p.at,
      kind: 'Payment',
      actor: p.actor,
      amountPaise: p.corrections[0]?.previousPaise ?? p.amountPaise,
    });
    for (const {
      date,
      at,
      actor,
      amountPaise,
      method,
      previousMethod,
      previousPaise,
      reason,
    } of p.corrections)
      events.push({
        date,
        at,
        actor,
        amountPaise,
        method,
        previousMethod,
        previousPaise,
        reason,
        kind: 'Correction',
      });
    for (const { date, at, actor, amountPaise, method, reason } of p.refunds)
      events.push({ date, at, actor, amountPaise, method, reason, kind: 'Refund' });
  }
  return events.reverse().sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
}

// Return one page of the requested history. The collection dialog uses its own full ledger.
export function studentProfile(s, batches, auth, day, { tab = 'overview', page }) {
  check(['overview', 'fees', 'payments', 'activity'].includes(tab), 'Invalid profile tab.');
  const result = { ...profile(s, batches), batchClass: batches.get(String(s.batchId))?.batchClass };
  if (!auth.can('fees')) {
    check(tab === 'overview', 'Fee history permission required.', 403);
    return result;
  }
  result.due = sum(s.ledger, (c) =>
    c.start <= day && (!s.archivedAt || c.start <= s.archivedAt) ? balance(c) : 0,
  );
  result.waived = sum(s.waivers, (w) => w.amountPaise);
  result.paid = sum(s.payments, (p) => p.amountPaise - sum(p.refunds, (r) => r.amountPaise));
  if (tab === 'overview') return result;
  const list = tab === 'fees' ? s.ledger : tab === 'payments' ? s.payments : activity(s);
  result.pages = Math.max(1, Math.ceil(list.length / 12));
  result.page = Math.min(result.pages, Math.max(1, parseInt(page, 10) || 1));
  const offset = (result.page - 1) * 12;
  if (tab === 'activity') result.events = list.slice(offset, offset + 12);
  else {
    const end = list.length - offset;
    const rows = list.slice(Math.max(0, end - 12), end).reverse();
    if (tab === 'fees') result.cycles = rows.map((c) => viewCycle(s, c, day));
    else result.payments = rows;
  }
  return result;
}
