import { esc, money } from '../core/format.js';
import { state } from '../core/state.js';

// Decimal text fields keep normal scrolling and never step a fee on wheel or arrow input.
export const moneyInput = (digits = 11) =>
  'type="text" inputmode="decimal" pattern="[0-9]{1,' +
  digits +
  '}([.][0-9]{1,2})?" title="Enter rupees with up to two decimal places"';

export function field(name, label, value = '', attrs = '', help = '', full = false) {
  return (
    '<div class="field ' +
    (full ? 'full' : '') +
    '"><label for="f-' +
    name +
    '">' +
    esc(label) +
    '</label><input id="f-' +
    name +
    '" name="' +
    name +
    '" value="' +
    esc(value) +
    '" ' +
    attrs +
    '>' +
    (help ? '<small>' + esc(help) + '</small>' : '') +
    '</div>'
  );
}

export function batchSelect(exclude = '') {
  const batches = state.data.batches.filter((b) => b._id !== exclude);
  return `<div class="field full"><label for="f-batchId">${exclude ? 'New batch' : 'Batch'}</label>
 <select id="f-batchId" name="batchId" required><option value="">Select a batch</option>
 ${batches.map((b) => `<option value="${esc(b._id)}">${esc(b.name)} · Class ${esc(b.batchClass || '—')} · ${money(b.monthlyFeePaise)}</option>`).join('')}</select></div>`;
}

export function methodField(value = 'Cash') {
  return `<div class="field"><label for="f-method">Payment method</label><select id="f-method" name="method">${[
    'Cash',
    'UPI',
    'Bank transfer',
    'Card',
    'Other',
  ]
    .map((m) => `<option ${m === value ? 'selected' : ''}>${m}</option>`)
    .join('')}</select></div>`;
}
