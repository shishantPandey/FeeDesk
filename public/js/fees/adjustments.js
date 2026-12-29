import { money, period } from '../core/format.js';
import { state } from '../core/state.js';
import { modalForm } from '../ui/dialogs.js';
import { field, methodField, moneyInput } from '../ui/fields.js';
import { balance, remaining, splitText, summaryLine } from './display.js';

export function adjustmentForm(kind, id) {
  const s = state.detail,
    waiver = kind === 'waive',
    correction = kind === 'correct';
  const item = waiver ? s.cycles.find((c) => c.start === id) : s.payments.find((p) => p.id === id);
  const value = waiver ? balance(item) : correction ? item.amountPaise : remaining(item);
  const title = waiver ? 'Waive fee' : correction ? 'Correct payment' : 'Refund payment';
  const help = waiver
    ? 'Reduce the remaining fee for this period.'
    : correction
      ? 'Enter the corrected total before refunds. Zero cancels an unrefunded payment. Changes apply to the original collection date.'
      : 'Record a refund already given. The latest months are reversed first and their balances reopen.';
  modalForm(
    title,
    kind,
    id,
    `<div class="full">${summaryLine(s, waiver ? 'Amount due' : 'Payment total', money(waiver ? value : item.amountPaise))}
 <p>${waiver ? period(item) : splitText(item.splits)}</p><p class="muted">${help}</p></div>` +
      field(
        'amount',
        correction ? 'Corrected total (₹)' : waiver ? 'Waiver amount (₹)' : 'Refund amount (₹)',
        value / 100,
        moneyInput() + ' required',
        '',
        waiver,
      ) +
      (waiver ? '' : methodField(item.method)) +
      field('reason', 'Reason (optional)', '', 'maxlength="200"', '', true),
    title,
  );
}
