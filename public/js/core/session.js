import { clearRoute, readRoute } from './router.js';
import { studentDashboard } from '../pages/student-dashboard.js';
import { showAuth } from '../pages/login.js';
import { setBranding } from '../ui/branding.js';
import { button, empty } from '../ui/components.js';
import { closeModal, notify } from '../ui/dialogs.js';
import { render } from '../ui/navigation.js';
import { api, refresh } from './api.js';
import { modal, root } from './dom.js';
import { esc } from './format.js';
import { state } from './state.js';

export async function reloadView() {
  if (await refresh()) {
    readRoute();
    const scroll = window.scrollY;
    await render();
    if (state.profileRoute) window.scrollTo(0, scroll);
  }
}

export async function start() {
  try {
    const auth = await api('/auth');

    state.passwordPolicy = auth.passwordPolicy || state.passwordPolicy;

    setBranding(auth.branding);

    if (!auth.authenticated) {
      showAuth(auth.setupRequired);
      return;
    }

    // Student dashboard
    if (auth.user.role === 'student') {
      const token = ++state.refreshToken;
      ++state.pendingView;
      ++state.detailToken;
      clearTimeout(state.searchTimer);
      const info = await api('/student/profile');
      if (state.refreshToken !== token) return;
      clearRoute();
      setBranding(info.branding);
      state.data = { user: auth.user, info };

      state.studentById = null;
      state.detail = null;
      state.page = 'student-dashboard';

      studentDashboard();
      return;
    }

    // Administrator and teacher dashboard
    if (await refresh()) {
      readRoute();
      state.pageNo = history.state?.pageNo || 1;
      render();
    }
  } catch (e) {
    root.innerHTML =
      '<div class="loading-screen">' +
      '<div class="brand-mark">F</div>' +
      '<h2>Could not connect</h2>' +
      '<p>' +
      esc(e.message) +
      '</p>' +
      '<button class="button" data-action="reload">' +
      'Try again</button></div>';
  }
}

export async function saved(message) {
  closeModal();
  try {
    await reloadView();
    notify(message);
  } catch (e) {
    if (!state.data && message !== 'Signed in.') return;
    state.data = null;
    state.studentById = null;
    root.innerHTML = `<main class="loading-screen">${empty(message, 'Saved successfully. Reload the data before continuing.', button('Reload data', 'reload', { primary: true }))}</main>`;
  }
}

export function checkDay() {
  if (!state.data || state.saving || document.hidden) return;
  const session = state.refreshToken;
  api('/auth')
    .then((auth) => {
      if (
        session === state.refreshToken &&
        auth.authenticated &&
        state.data &&
        !state.saving &&
        JSON.stringify(auth.user) !== JSON.stringify(state.data.user)
      ) {
        closeModal();

        if (auth.user.role === 'student' || state.data.user.role === 'student') {
          return start();
        }

        return reloadView();
      }
      if (session === state.refreshToken && !auth.authenticated && !state.saving) {
        closeModal();
        showAuth(auth.setupRequired);
        notify('Session ended. Please sign in.', true);
      }
    })
    .catch(() => {});
  if (modal.open || state.data?.user?.role === 'student') {
    return;
  }
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata',
  }).format(new Date());
  if (day !== state.data.today) reloadView().catch((e) => notify(e.message, true));
}
