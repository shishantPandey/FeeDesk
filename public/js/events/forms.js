import { loginRequest } from '../student-profile/manage-login.js';
import { api } from '../core/api.js';
import { $ } from '../core/dom.js';
import { money } from '../core/format.js';
import { isAdmin } from '../core/permissions.js';
import { saved, start } from '../core/session.js';
import { byId, state, student } from '../core/state.js';
import { selectedPeriods } from '../fees/collection.js';
import { sumBy } from '../fees/display.js';
import { loadReport } from '../pages/reports.js';
import { saveSettings } from '../pages/settings.js';
import { inlineError, notify } from '../ui/dialogs.js';
import { render } from '../ui/navigation.js';

function requestFor(form) {
  const raw = new FormData(form),
    data = Object.fromEntries(raw);
  const { type, id } = form.dataset;
  if (type === 'student-login') return loginRequest(id, data);
  if (type === 'teacher' && isAdmin()) {
    data.permissions = raw.getAll('permissions');
    data.examSubjects=raw.getAll('examSubjects');data.examBatches=raw.getAll('examBatches');
    data.enabled = raw.has('enabled');
  }
  if (type === 'batch' || type === 'teacher')
    return [
      (type === 'batch' ? '/batches' : '/teachers') + (id ? '/' + id : ''),
      id ? 'PATCH' : 'POST',
      data,
      (type === 'batch' ? 'Batch' : 'Teacher') + (id ? ' updated.' : ' added.'),
    ];
  form.dataset.key ||= crypto.randomUUID();
  data.submissionId = form.dataset.key;
  if (data.batchId) data.batchFeePaise = byId(state.data.batches, data.batchId)?.monthlyFeePaise;
  if (type === 'student') {
    if (!id && data.password === '') delete data.password;
    if ($('#custom-toggle') && !$('#custom-toggle').checked) data.customFee = null;
    if (id) data.rev = (state.profile?._id === id ? state.profile : student(id)).rev;
    return [
      '/students' + (id ? '/' + id : ''),
      id ? 'PATCH' : 'POST',
      data,
      id ? 'Student updated.' : 'Student added.',
    ];
  }
  const s = state.detail;
  data.rev = s.rev;
  if (type === 'transfer') data.keepCustom = data.rate === 'keep';
  if (type === 'payments') {
    if (data.mode === 'automatic') data.ratePaise = s.monthlyFeePaise;
    else {
      data.starts = raw.getAll('starts');
      data.totalPaise = sumBy(selectedPeriods(), (x) => Number(x.dataset.balance));
    }
  }
  if (type === 'refund' || type === 'correct') data.paymentId = id;
  if (type === 'waive') data.start = id;
  const message = {
    transfer: 'Student transferred.',
    payments: 'Payment of ' + money(Math.round(Number(data.amount) * 100)) + ' recorded.',
    waive: 'Fee waived.',
    refund: 'Refund recorded.',
    correct: 'Payment corrected.',
  }[type];
  return ['/students/' + s._id + '/' + type, 'POST', data, message];
}

export async function onSubmit(e) {
  const form = e.target;
  e.preventDefault();
  if (form.id === 'range-form') {
    await loadReport();
    return;
  }
  if (state.saving || !['auth-form', 'modal-form', 'settings-form', 'password-form'].includes(form.id))
    return;
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  state.saving = true;
  submit.disabled = true;
  const error = form.querySelector('#form-error,#auth-error,#password-error');
  error.hidden = true;
  try {
    if (form.id === 'password-form') {
      const data = Object.fromEntries(new FormData(form));

      if (data.password !== data.confirmPassword) {
        throw new Error('New passwords do not match.');
      }

      if (data.currentPassword === data.password) {
        throw new Error('New password must be different from your current password.');
      }

      const endpoint = state.data.user.role === 'student' ? '/student/password' : '/password';

      await api(endpoint, 'POST', {
        currentPassword: data.currentPassword,
        password: data.password,
      });

      form.reset();

      notify('Password changed. Other sessions signed out.');

      return;
    }
    if (form.id === 'settings-form') {
      await saveSettings(form);
      render();
      notify('Settings saved.');
      return;
    }
    if (form.id === 'auth-form') {
      const result = await api(
        form.dataset.setup === 'true' ? '/setup' : '/login',
        'POST',
        Object.fromEntries(new FormData(form)),
      );

      if (result.role === 'student') {
        await start();
        return;
      }

      state.page = 'dashboard';

      await saved('Signed in.');

      return;
    }
    const [path, method, data, message] = requestFor(form);
    const result = await api(path, method, data);
    await saved(result.rollNumber ? message + ' Roll ' + result.rollNumber : message);
  } catch (e) {
    if (form.id === 'password-form') {
      error.textContent = e.message;
      error.hidden = false;
      return;
    }
    if (!e.status && form.id !== 'auth-form')
      inlineError(
        Error(
          'Could not confirm the save. Retry the same details or refresh and check history before entering it again.',
        ),
      );
    else inlineError(e);
  } finally {
    submit.disabled = false;
    state.saving = false;
  }
}
