import { date, esc, money } from '../core/format.js';
import { button } from '../ui/components.js';
import { actorLine, remaining, splitText } from './display.js';

const reasonLine = (entry) => (entry.reason ? '<br>' + esc(entry.reason) : '');

export function paymentCard(p) {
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
