import { api } from '../core/api.js';
import { state } from '../core/state.js';
import { esc } from '../core/format.js';
import { modalForm } from '../ui/dialogs.js';
import { field } from '../ui/fields.js';

const messages = {
  disable: 'Login disabled. Other sessions signed out.',
  enable: 'Student login enabled.',
  signout: 'Student signed out on all devices.',
  custom: 'Student password saved.',
  reset: 'Password reset to the student ID.',
};

export async function manageLogin(s) {
  const token = state.detailToken;
  const { enabled, revision } = await api('/students/' + s._id + '/login');
  if (token !== state.detailToken || s !== state.profile) return;
  const missing = enabled === null;
  const status = missing ? 'No login yet' : enabled ? 'Enabled' : 'Disabled';
  modalForm(
    'Manage login',
    'student-login',
    s._id,
    `
    <div class="full login-summary"><strong>${esc(s.name)}</strong>
      <span>${esc(s.studentCode)} · ${status}</span></div>
    <input name="revision" type="hidden" value="${esc(revision)}">
    <label class="field full">Action
      <select name="action" id="login-action" required>
        <option value="">Choose an action</option>
        <option value="custom">${missing ? 'Create login with a' : 'Set a'} custom password</option>
        <option value="reset">${missing ? 'Create login using' : 'Reset password to'} student ID</option>
        ${missing ? '' : enabled ? '<option value="signout">Sign out on all devices</option><option value="disable">Disable login</option>' : '<option value="enable">Enable login</option>'}
      </select>
    </label>
    <div class="full" id="login-passwords" hidden>
      ${field('password', 'New password', '', 'type="password" autocomplete="new-password" disabled required minlength="' + state.passwordPolicy.student + '" maxlength="128"', 'At least ' + state.passwordPolicy.student + ' characters.')}
      ${field('confirmPassword', 'Confirm password', '', 'type="password" autocomplete="new-password" disabled required maxlength="128"')}
    </div>
    <p id="login-note" class="full notice" aria-live="polite" hidden></p>
    <label class="full tick" hidden id="login-confirm"><input type="checkbox" required disabled> I understand that anyone who knows this ID can sign in.</label>
  `,
    'Apply change',
  );
  const form = document.querySelector('#modal-form');
  const select = form.querySelector('#login-action');
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  select.addEventListener('change', () => {
    const action = select.value;
    const custom = form.querySelector('#login-passwords');
    custom.hidden = action !== 'custom';
    for (const input of custom.querySelectorAll('input')) {
      input.disabled = custom.hidden;
      input.value = '';
    }
    const warning = form.querySelector('#login-confirm');
    warning.hidden = action !== 'reset';
    const checkbox = warning.querySelector('input');
    checkbox.checked = false;
    checkbox.disabled = warning.hidden;
    const note = form.querySelector('#login-note');
    note.hidden = !action;
    note.textContent =
      action === 'disable'
        ? 'Signs out this student and blocks sign-in. Fees and enrolment stay unchanged.'
        : action === 'enable'
          ? 'Restores access with the current password.'
          : action === 'signout'
            ? 'Ends all sessions. The student can sign in again with the current password.'
            : (action === 'reset' ? 'New password will be ' + s.studentCode + '. ' : '') +
              (missing
                ? 'This creates an enabled login.'
                : 'Signs out all devices.' + (!enabled ? ' Login stays disabled.' : ''));
    submit.disabled = !action;
  });
}

export function loginRequest(id, data) {
  const { action, revision, password, confirmPassword } = data;
  const body = { action, revision };
  if (action === 'custom') {
    if (password !== confirmPassword)
      throw Object.assign(Error('Passwords do not match.'), { status: 400 });
    body.password = password;
  }
  return ['/students/' + id + '/login', 'PATCH', body, messages[action]];
}
