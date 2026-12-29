import { body, root, toast } from '../core/dom.js';
import { clearRoute } from '../core/router.js';
import { state } from '../core/state.js';
import { brand, setBranding } from '../ui/branding.js';
import { icon } from '../ui/icons.js';

export function showAuth(setup) {
  const { siteName, subtitle, logo } = state.branding;
  setBranding({ siteName, subtitle, logo });
  ++state.refreshToken;
  ++state.pendingView;
  ++state.detailToken;
  clearTimeout(state.searchTimer);
  toast.hidden = true;
  if (state.data) clearRoute();
  state.data = null;
  state.profile = state.profileRoute = null;
  state.roster = { overview: {}, student: {}, fee: {}, choose: {} };
  state.studentById = null;
  state.detail = null;
  state.search = state.studentSearch = state.teacherSearch = '';
  state.pageNo = 1;
  state.filter = 'Due';
  state.studentFilter = 'Active';
  body.innerHTML = '';
  root.innerHTML =
    '<div class="auth"><div class="auth-intro">' +
    brand() +
    '<div><h1>Every student.<br>Every fee. In one place.</h1><p>Track monthly fees from each student’s joining date, record payments and manage your institute without spreadsheets.</p></div><div class="auth-example"><div class="label">How fee periods work</div><div class="period"><div>10 Jan – 10 Feb<br><small>First monthly fee</small></div><span class="status paid">Paid</span></div><div class="period"><div>10 Feb – 10 Mar<br><small>Next monthly fee</small></div><span class="status due">Due</span></div></div></div><div class="auth-body"><form class="auth-form" id="auth-form" data-setup="' +
    setup +
    '"><h2>' +
    (setup ? 'Set up your admin' : 'Welcome back') +
    '</h2><p>' +
    (setup ? 'Create the institute’s only administrator account.' : 'Sign in to your account.') +
    '</p>' +
    (setup
      ? '<div class="field"><label for="token">Private setup code</label><input id="token" name="token" required autocomplete="off" placeholder="Code shown in the server terminal"><small>Available only on the server during first-time setup.</small></div>'
      : '') +
    (!setup
      ? `<div class="field">
       <label class="tick">
         <input
           type="checkbox"
           name="studentLogin"
           value="yes"
         >
         Student login
       </label>
     </div>`
      : '') +
    '<div class="field"><label for="username">Username or Student ID</label><input id="username" name="username" required autocomplete="username" maxlength="40" placeholder="Enter username or student ID"></div><div class="field"><label for="password">Password</label><input id="password" type="password" name="password" required maxlength="128" ' +
    (setup
      ? 'minlength="' + state.passwordPolicy.admin + '" autocomplete="new-password"'
      : 'autocomplete="current-password"') +
    ' placeholder="' +
    (setup ? 'At least ' + state.passwordPolicy.admin + ' characters' : 'Enter password') +
    '"></div><div class="error-box" id="auth-error" hidden></div><button class="button primary" type="submit">' +
    (setup ? 'Create admin account' : 'Sign in') +
    icon('arrow') +
    '</button>' +
    (setup
      ? ''
      : '<p class="support">Students should select Student login and enter their student ID.</p>') +
    '</form></div></div>';
}
