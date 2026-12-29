import { api } from '../core/api.js';
import { saved } from '../core/session.js';
import { state } from '../core/state.js';
import { confirmAction } from '../ui/dialogs.js';

export async function confirmChange(action, id, el) {
  state.saving = true;
  el.disabled = true;
  if (action === 'confirm-archive') {
    el.dataset.key ||= crypto.randomUUID();
    await api('/students/' + id + '/archive', 'POST', {
      rev: state.detail.rev,
      submissionId: el.dataset.key,
    });
    await saved('Student archived.');
  } else {
    const batch = action === 'confirm-delete-batch';
    await api((batch ? '/batches/' : '/teachers/') + id, 'DELETE', {});
    await saved(batch ? 'Batch deleted.' : 'Teacher removed.');
  }
}

export function askForConfirmation(action, id) {
  switch (action) {
    case 'delete-batch':
      confirmAction(
        'Delete batch?',
        'Only batches with no current or former students can be removed.',
        'confirm-delete-batch',
        id,
      );
      break;
    case 'archive-student':
      confirmAction(
        'Archive student?',
        'This stops new bills. Existing dues remain payable. Any advances stay in payment history and can be refunded.',
        'confirm-archive',
        id,
      );
      break;
    case 'remove-teacher':
      confirmAction(
        'Remove teacher?',
        'This removes the teacher’s login and contact details. Their recorded fee activity will stay in Reports.',
        'confirm-remove',
        id,
      );
      break;
  }
}
