import { field } from './fields.js';
import { state } from '../core/state.js';

export function passwordForm() {
  const role = state.data.user.role;

  const min = state.passwordPolicy[role];

  return `
    <form class="panel password-panel" id="password-form">

      <div class="dialog-body">

        <h2>Change password</h2>

        ${field(
          'currentPassword',
          'Current password',
          '',
          'type="password" required maxlength="128" autocomplete="current-password"'
        )}

        ${field(
          'password',
          'New password',
          '',
          `type="password" required minlength="${min}" maxlength="128" autocomplete="new-password"`,
          `Use at least ${min} characters.`
        )}

        ${field(
          'confirmPassword',
          'Confirm new password',
          '',
          'type="password" required maxlength="128" autocomplete="new-password"'
        )}

        <div
          class="error-box"
          id="password-error"
          role="alert"
          hidden
        ></div>

      </div>

      <div class="dialog-actions">
        <button class="button primary" type="submit">
          Change password
        </button>
      </div>

    </form>
  `;
}