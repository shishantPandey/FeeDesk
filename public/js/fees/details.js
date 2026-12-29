import { date, esc, money } from '../core/format.js';
import { can, isAdmin } from '../core/permissions.js';
import { state } from '../core/state.js';
import { button, empty, tabs } from '../ui/components.js';
import { openModal } from '../ui/dialogs.js';
import {
  actorLine,
  actorName,
  balance,
  periodCard,
  remaining,
  splitText,
  sumBy,
  summaryLine,
} from './display.js';

const reasonLine = (entry) => (entry.reason ? '<br>' + esc(entry.reason) : '');

function paymentCard(p) {
  return `<article class="history-entry"><div class="history-row"><b>${date(p.date)} · ${esc(p.method)}</b>
 <strong>${money(p.amountPaise)}</strong></div>
 ${actorLine('Collected', p)}<p class="muted">${splitText(p.splits)}</p>
 ${p.note ? `<p>${esc(p.note)}</p>` : ''}
 ${p.corrections.map((r) => `<div class="audit">${date(r.date)} · Corrected ${money(r.previousPaise)} (${esc(r.previousMethod)}) to ${money(r.amountPaise)} (${esc(r.method)})${reasonLine(r)}${actorLine('Corrected', r)}</div>`).join('')}
 ${p.refunds.map((r) => `<div class="audit">${date(r.date)} · Refunded ${money(r.amountPaise)} by ${esc(r.method)}<br>${splitText(r.splits)}${reasonLine(r)}${actorLine('Refunded', r)}</div>`).join('')}
 <div class="history-row"><b>Net ${money(remaining(p))}</b><div class="actions">
 ${button('Correct', 'correct', { id: p.id, small: true })}
 ${remaining(p) > 0 ? button('Refund', 'refund', { id: p.id, small: true, extra: 'danger' }) : ''}</div></div></article>`;
}

export function studentDetail(s, tab = 'Periods', page = 1) {
  if (!can('fees'))
    return openModal(
      s.name,
      `<div class="dialog-body">${summaryLine(s, 'Phone', s.phone || '—')}<p>Guardian · ${esc(s.guardian || '—')}</p><p>Joined ${date(s.joiningDate)} · Roll ${esc(s.rollNumber)}</p></div>`,
      `<div class="dialog-actions">${!s.archivedAt ? button('Archive', 'archive-student', { id: s._id }) + button('Transfer', 'transfer', { id: s._id }) : ''}${button('Edit details', 'edit-student', { id: s._id })}${button('Close', 'close')}</div>`,
    );
  state.history = tab;
  const due = sumBy(
    s.cycles.filter((c) => c.status === 'Due'),
    balance,
  );
  const changes = [
    ...s.transfers.map((t) => ({
      date: t.date,
      desc:
        'Transferred from ' +
        t.from +
        (t.fromRollNumber ? ' (roll ' + t.fromRollNumber + ')' : '') +
        ' to ' +
        t.to,
    })),
    ...s.waivers.map((w) => ({
      date: w.date,
      desc:
        'Waived ' +
        money(w.amountPaise) +
        ' for ' +
        date(w.start) +
        (w.reason ? ' · ' + w.reason : '') +
        (isAdmin()
          ? w.actor
            ? ' · Waived by ' + actorName(w.actor)
            : ' · Staff member not recorded'
          : ''),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const [list, renderRow] =
    tab === 'Periods'
      ? [[...s.cycles].reverse(), periodCard]
      : tab === 'Payments'
        ? [[...s.payments].reverse(), paymentCard]
        : [
            changes,
            (x) =>
              `<div class="history-entry"><strong>${date(x.date)}</strong><p>${esc(x.desc)}</p></div>`,
          ];
  const items =
    list
      .slice((page - 1) * 12, page * 12)
      .map(renderRow)
      .join('') || empty('No entries yet', 'New entries will appear here.');
  const meta = [
    ['Roll number', s.rollNumber],
    ['Student ID', s.studentCode],
    ['Batch', s.batch],
    ['Joining date', date(s.joiningDate)],
    [s.customFeePaise != null ? 'Custom monthly fee' : 'Monthly fee', money(s.monthlyFeePaise)],
    ['Phone', s.phone],
    ['Guardian', s.guardian],
  ];
  openModal(
    s.name,
    `<div class="dialog-body">
 <div class="details-meta">${meta.map(([k, v]) => `<div><span>${k}</span><strong>${esc(v || '—')}</strong></div>`).join('')}</div>
 <div class="summary-line"><div><small>Total due</small><strong>${money(due)}</strong></div>
 ${!s.archivedAt || due ? button('Collect fee', 'pay', { id: s._id, primary: true }) : ''}</div>
 ${s.archivedAt ? `<p>Archived on ${date(s.archivedAt)}</p>` : ''}
 ${tabs(['Periods', 'Payments', 'Changes'], tab, 'history-tab')}
 ${items}
 <div class="pager">${page > 1 ? button('Previous', 'history-page', { id: String(page - 1), small: true }) : ''}
 ${page * 12 < list.length ? button('Next', 'history-page', { id: String(page + 1), small: true }) : ''}</div></div>`,
    `<div class="dialog-actions">${!s.archivedAt ? button('Archive', 'archive-student', { id: s._id, extra: 'danger' }) + button('Transfer', 'transfer', { id: s._id }) : ''}
 ${button('Edit details', 'edit-student', { id: s._id })}${button('Close', 'close')}</div>`,
  );
}
