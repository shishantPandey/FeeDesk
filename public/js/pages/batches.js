import { esc, money } from '../core/format.js';
import { can } from '../core/permissions.js';
import { byId, state } from '../core/state.js';
import { button, empty, headline, pager, portion } from '../ui/components.js';
import { modalForm } from '../ui/dialogs.js';
import { field, moneyInput } from '../ui/fields.js';

export function batchesPage() {
  const list = state.data.batches || [];
  if (!list.length)
    return (
      headline(
        'Batches',
        'Create fee batches and view active student enrolments.',
        button('Add batch', 'add-batch', { icon: 'plus', primary: true }),
      ) +
      '<section class="panel">' +
      empty(
        'No batches yet',
        'Create a batch before admitting students.',
        button('Create batch', 'add-batch', { icon: 'plus', primary: true }),
      ) +
      '</section>'
    );
  return (
    headline(
      'Batches',
      'Manage unique batch names, classes and monthly fees.',
      button('Add batch', 'add-batch', { icon: 'plus', primary: true }),
    ) +
    '<section class="panel"><div class="table-scroll batch-table"><table><thead><tr><th>Batch name</th><th>Class</th><th>Monthly fee</th><th>Active students</th><th>Action</th></tr></thead><tbody>' +
    portion(list)
      .map(
        (b) =>
          '<tr><td><strong>' +
          esc(b.name) +
          '</strong><small class="batch-id">' +
          esc(b._id) +
          '</small></td><td>' +
          esc(
            b.batchClass
              ? b.batchClass +
                  (b.batchClass === '1'
                    ? 'st'
                    : b.batchClass === '2'
                      ? 'nd'
                      : b.batchClass === '3'
                        ? 'rd'
                        : 'th') +
                  ' class'
              : '—',
          ) +
          '</td><td class="money">' +
          money(b.monthlyFeePaise) +
          '</td><td>' +
          (can('students')
            ? button(String(b.activeStudentCount), 'batch-students', { id: b._id, small: true })
            : String(b.activeStudentCount)) +
          '</td><td><div class="table-actions">' +
          button('View fees', 'batch-fees', { id: b._id, small: true, icon: 'wallet' }) +
          button('Edit', 'edit-batch', {
            id: b._id,
            small: true,
            icon: 'edit',
          }) +
          (b.hasHistory
            ? ''
            : button('Delete', 'delete-batch', {
                id: b._id,
                small: true,
                extra: 'danger',
              })) +
          '</div></td></tr>',
      )
      .join('') +
    '</tbody></table></div><div class="panel-foot">' +
    list.length +
    (list.length === 1 ? ' batch' : ' batches') +
    pager(list.length) +
    '</div></section>'
  );
}

export function batchForm(id) {
  const batch = id ? byId(state.data.batches, id) : null;
  const classOptions =
    '<option value="">Select class</option>' +
    Array.from({ length: 12 }, (_, i) => i + 1)
      .map(
        (n) =>
          '<option value="' +
          n +
          '" ' +
          (batch?.batchClass === String(n) ? 'selected' : '') +
          '>' +
          n +
          (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th') +
          ' class</option>',
      )
      .join('');
  modalForm(
    batch ? 'Edit batch' : 'Add batch',
    'batch',
    id,
    field(
      'name',
      'Unique batch name',
      batch?.name || '',
      'required maxlength="80" placeholder="e.g. PCM Morning"',
      '',
      true,
    ) +
      '<div class="field full"><label for="f-batchClass">Class</label><select id="f-batchClass" name="batchClass" required>' +
      classOptions +
      '</select></div>' +
      field(
        'monthlyFee',
        'Monthly fee (₹)',
        batch ? batch.monthlyFeePaise / 100 : '',
        moneyInput(7) + ' required placeholder="2500"',
        'Existing bills, advances and individual rates stay unchanged.',
        true,
      ),
    batch ? 'Save changes' : 'Create batch',
    batch && !batch.hasHistory ? button('Delete batch', 'delete-batch', { id, extra: 'danger' }) : '',
  );
}
