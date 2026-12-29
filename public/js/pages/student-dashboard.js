import { root } from '../core/dom.js';
import { date } from '../core/format.js';
import { state } from '../core/state.js';
import { identity, infoPanel } from '../student-profile/overview.js';
import { brand } from '../ui/branding.js';
import { button } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { passwordForm } from '../ui/password-form.js';

export function studentDashboard() {
  const { user, info } = state.data;
  root.innerHTML = `
    <header class="portal-header"><div>${brand()}
      ${button('Sign out', 'logout', { icon: 'logout', small: true })}
    </div></header>
    <main class="student-portal">
      <section class="panel profile-head">
        ${identity({ ...user, ...info })}
      </section>
      <div class="profile-columns">
        <div class="portal-info">
          ${infoPanel('My enrolment', [
            ['Student ID', user.username],
            ['Joined', date(info.joiningDate)],
            ['Class', info.batchClass],
            ['Batch', info.batch],
            ['Roll number', user.rollNumber],
          ])}
          <section class="panel portal-tests">
            ${icon('file')}<div><h2>My tests</h2><p>No tests are available yet.</p></div>
          </section>
        </div>
        ${passwordForm()}
      </div>
    </main>`;
}
