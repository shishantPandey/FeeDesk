import { date, esc, money } from '../core/format.js';
import { profilePath } from '../core/router.js';
import { actorLine, periodCard } from '../fees/display.js';
import { paymentCard } from '../fees/details.js';
import { empty } from '../ui/components.js';

function eventCard(event) {
  const amount = event.amountPaise == null ? '' : money(event.amountPaise);
  const detail =
    event.kind === 'Transfer'
      ? esc(event.from) + ' → ' + esc(event.to)
      : event.kind === 'Waiver'
        ? 'For ' + date(event.start)
        : event.kind === 'Correction'
          ? 'Previously ' +
            money(event.previousPaise) +
            ' · ' +
            esc(event.previousMethod) +
            ' → ' +
            esc(event.method)
          : esc(event.method);
  return `<article class="history-entry">
    <div class="history-row"><strong>${esc(event.kind)} · ${date(event.date)}</strong><b>${amount}</b></div>
    ${detail ? '<p>' + detail + '</p>' : ''}
    ${event.reason ? '<p>' + esc(event.reason) + '</p>' : ''}
    ${event.actor ? actorLine('Recorded', event) : ''}
  </article>`;
}

export function historyPanel(s, tab) {
  const [list, card] =
    tab === 'fees'
      ? [s.cycles, periodCard]
      : tab === 'payments'
        ? [s.payments, paymentCard]
        : [s.events, eventCard];
  const link = (page, label) =>
    `<a class="button small" href="${profilePath(s._id, tab, page)}" data-route>${label}</a>`;
  return `<section class="panel profile-list">
    ${list.map(card).join('') || empty('No entries yet', 'Records will appear here when added.')}
    ${
      s.pages > 1
        ? `<div class="pager">${s.page > 1 ? link(s.page - 1, 'Previous') : ''}
    Page ${s.page} of ${s.pages} ${s.page < s.pages ? link(s.page + 1, 'Next') : ''}</div>`
        : ''
    }
  </section>`;
}
