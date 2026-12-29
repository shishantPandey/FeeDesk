import { $, body } from '../core/dom.js';
import { date, esc, money, period } from '../core/format.js';
import { state } from '../core/state.js';
import { button } from '../ui/components.js';
import { modalForm } from '../ui/dialogs.js';
import { field, methodField, moneyInput } from '../ui/fields.js';
import { balance, sumBy, summaryLine } from './display.js';

export function payForm(s, start, selected, months = 12) {
  const rows = payablePeriods(s);
  const due = rows.filter((c) => c.start <= s.today);
  const advances = rows.filter((c) => c.start > s.today);
  const automatic = !start && !selected;
  months = Math.max(months, advances.findIndex((c) => c.start === start) + 1);
  const future = advances.slice(0, months);
  const marks = new Set(selected || [start || due[0]?.start]);
  const group = (list) =>
    list
      .map(
        (c) => `<label class="period-choice">
 <input type="checkbox" name="starts" value="${c.start}" data-balance="${balance(c)}" ${marks.has(c.start) ? 'checked' : ''}>
 <span>${period(c)}<small>${esc(c.batch)}${c.paidPaise ? ' · Part paid' : ''}</small></span>
 <b>${money(balance(c))}</b></label>`,
      )
      .join('');
  const show = future.some((c) => marks.has(c.start)) || !due.length;
  modalForm(
    'Collect fee',
    'payments',
    s._id,
    `<div class="full">
 ${summaryLine(s, 'Total due', '₹0')}
 <div class="payment-mode" role="group" aria-label="How to apply this payment">
   <label><input type="radio" name="mode" value="automatic" ${automatic ? 'checked' : ''}>Enter amount</label>
   <label><input type="radio" name="mode" value="manual" ${automatic ? '' : 'checked'}>Select months</label>
 </div>
 <p id="amount-help" class="muted">Oldest unpaid fees are covered first. ${s.archivedAt ? 'Only existing dues can be paid.' : 'Any extra pays future months in advance.'}</p>
 <fieldset id="period-picker">
 ${
   due.length
     ? `<div class="history-row"><h3>Fees due</h3><label class="tick"><input type="checkbox" id="all-due">Select all dues</label></div>
 <div class="period-list" id="dues">${group(due)}</div>`
     : ''
 }
 ${
   !s.archivedAt
     ? `<details class="advance" ${show ? 'open' : ''}><summary>Advance payments</summary>
 <div class="period-list">${group(future) || '<p>All these periods are settled.</p>'}</div>
 ${months < advances.length ? button('Show more months', 'more-months', { id: String(months + 12), small: true }) : ''}</details>`
     : ''
 }
 </fieldset>
 </div>` +
      field(
        'amount',
        'Amount received (₹)',
        '',
        moneyInput() + ' required placeholder="Enter amount"',
        '',
      ) +
      methodField() +
      field('note', 'Note / reference (optional)', '', 'maxlength="200"', '', true) +
      '<div id="allocation" class="full" aria-live="polite"></div>',
    'Collect payment',
  );
  updateSelection(true);
  if (automatic && matchMedia('(pointer:fine)').matches) $('#f-amount').focus({ preventScroll: true });
  if (start) {
    const checked = $('#modal-form input[name="starts"]:checked');
    if (checked) {
      const container = checked.closest('.period-list');
      container.scrollTop = checked.closest('.period-choice').offsetTop - container.offsetTop;
    }
  }
}

function payablePeriods(s) {
  return [...s.cycles, ...s.future]
    .filter((c) => balance(c) > 0)
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function selectedPeriods() {
  return Array.from(body.querySelectorAll('input[name="starts"]:checked'));
}

export function updateSelection(resetAmount) {
  const s = state.detail;
  const automatic = $('#modal-form input[name="mode"]:checked').value === 'automatic';
  const picker = $('#period-picker');
  picker.hidden = picker.disabled = automatic;
  $('#amount-help').hidden = !automatic;
  const dues = Array.from(body.querySelectorAll('#dues input'));
  const dueCount = dues.filter((x) => x.checked).length;
  if ($('#all-due')) {
    $('#all-due').checked = dueCount === dues.length;
    $('#all-due').indeterminate = dueCount > 0 && dueCount < dues.length;
  }
  const chosen = automatic
    ? payablePeriods(s)
    : selectedPeriods().map((x) => ({ start: x.value, balancePaise: Number(x.dataset.balance) }));
  const total = sumBy(chosen, balance);
  const totalDue = sumBy(
    chosen.filter((c) => c.start <= s.today),
    balance,
  );
  const field = $('#f-amount');
  const summary = $('#modal-form .summary-line > div:last-child');
  summary.querySelector('small').textContent = automatic ? 'Total due' : 'Total selected';
  summary.querySelector('strong').textContent = money(automatic ? totalDue : total);
  if (resetAmount && !field.dataset.manual) field.value = !automatic && total ? total / 100 : '';
  let left = Math.round(Number(field.value) * 100) || 0;
  $('#modal-form button[type="submit"]').disabled =
    !total || left <= 0 || left > total || !field.validity.valid;
  const area = $('#allocation');
  if (!total) {
    area.innerHTML =
      '<small>' +
      (automatic
        ? 'No payable fees or advance periods available.'
        : 'Select one or more months to continue.') +
      '</small>';
    return;
  }
  if (left > total) {
    area.innerHTML = `<div class="error-box">The most you can apply ${automatic ? 'to these fees' : 'to these months'} is ${money(total)}.</div>`;
    return;
  }
  if (left <= 0 || !field.validity.valid) {
    area.innerHTML =
      field.value && !field.validity.valid
        ? '<div class="error-box">Use digits and up to two decimal places.</div>'
        : '';
    return;
  }
  const breakdown = [];
  for (const c of chosen) {
    if (!left) break;
    const paid = Math.min(left, balance(c));
    left -= paid;
    breakdown.push(
      `<div class="rate-summary"><span>${date(c.start)}${c.start > s.today ? ' · Advance' : ''}${paid < balance(c) ? ' · Partial' : ''}</span><strong>${money(paid)}</strong></div>`,
    );
  }
  area.innerHTML = `<div class="allocation"><b>Payment breakdown</b>${breakdown.join('')}</div>`;
}

export function showMoreMonths(id) {
  const data = new FormData($('#modal-form'));
  const manual = $('#f-amount').dataset.manual;
  const key = $('#modal-form').dataset.key;
  payForm(state.detail, null, data.getAll('starts'), Number(id));
  if (key) $('#modal-form').dataset.key = key;
  for (const key of ['method', 'note', 'amount']) $('#f-' + key).value = data.get(key);
  if (manual) $('#f-amount').dataset.manual = 'yes';
  updateSelection(false);
  $('.advance').open = true;
  $('.advance').scrollIntoView({ block: 'nearest' });
}
