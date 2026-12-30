import { state } from '../core/state.js';
import { esc } from '../core/format.js';

export function bindExamAccess() {
  const panel = document.querySelector('.exam-access');
  panel?.addEventListener('change', ({ target }) => {
    if (!target.checked || target.name === 'permissions') return;
    for (const box of panel.querySelectorAll('input')) {
      if (box.name === target.name && box !== target && (box.value === '*' || target.value === '*'))
        box.checked = false;
    }
  });
}

export function examAccess(teacher) {
  const { examPermissions, examSubjects, batches } = state.data;
  function group(title, key, rows) {
    const checked = teacher?.[key] || [];
    return `<h3>${title}</h3><div>${rows.map(([id, label]) => `<label><input type="checkbox" name="${key}" value="${esc(id)}" ${checked.includes(id) ? 'checked' : ''}> ${esc(label)}</label>`).join('')}</div>`;
  }
  return `<section class="full access-options exam-access">
 ${group('Examination permissions', 'permissions', Object.entries(examPermissions))}
 <small>Select subjects and batches. Staff need access to every subject and batch on a paper. Papers using shared questions require All batches. All includes future entries. Review and editing other authors’ questions also require key access. Correcting private results also requires answer-key access. Publishing solution reviews requires both publishing and answer-key access. Authors can see their own keys. Only admins can approve their own questions.</small>
 ${group('Subject access', 'examSubjects', [['*', 'All subjects'], ...examSubjects.map((s) => [s._id, 'Class ' + s.classNo + ' · ' + s.name])])}
 ${group('Batch access', 'examBatches', [['*', 'All batches and shared questions'], ...batches.map((b) => [b._id, b.name + ' · Class ' + b.batchClass])])}
 </section>`;
}
