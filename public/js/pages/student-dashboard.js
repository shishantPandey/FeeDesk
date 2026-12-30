import { root } from '../core/dom.js';
import { date } from '../core/format.js';
import { state } from '../core/state.js';
import { identity, infoPanel } from '../student-profile/overview.js';
import { brand } from '../ui/branding.js';
import { button } from '../ui/components.js';
import { historyPanel } from '../results/history.js';
import { myTests } from '../papers/my-tests.js';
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
          <section class="panel my-tests"></section>
        </div>
        ${passwordForm()}
      </div>
      <section class="panel results" data-result-history></section>
    </main>`;
  historyPanel(root.querySelector('[data-result-history]'));
  myTests(root.querySelector('.my-tests'));
}
