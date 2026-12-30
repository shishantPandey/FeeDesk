import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { can } from '../core/permissions.js';
import { profilePath } from '../core/router.js';
import { state } from '../core/state.js';
import { button } from '../ui/components.js';
import { openModal } from '../ui/dialogs.js';
import { historyPanel as examHistory } from '../results/history.js';
import { historyPanel } from '../student-profile/history.js';
import { overview, profileHeader, profileMetrics } from '../student-profile/overview.js';

export function profileActions(s) {
  openModal(
    'More actions',
    `<div class="dialog-body profile-more">
    <strong>${esc(s.name)} · ${esc(s.studentCode)}</strong>
    ${button('Manage login', 'manage-login', { id: s._id, icon: 'settings' })}
    ${button('Transfer batch', 'transfer', { id: s._id })}
    ${button('Archive student', 'archive-student', { id: s._id, extra: 'danger' })}
  </div>`,
  );
}

function tabs(s, active) {
  if (!can('fees')) return '';
  const links = ['Overview', 'Fees', 'Payments', 'Activity'].map((label) => {
    const tab = label.toLowerCase();
    return `<a href="${profilePath(s._id, tab)}" data-route ${tab === active ? 'aria-current="page"' : ''}>${label}</a>`;
  });
  return '<nav aria-label="Student profile" class="profile-tabs">' + links.join('') + '</nav>';
}

export async function loadProfile() {
  const { id, tab, page } = state.profileRoute;
  const view = state.pendingView;
  const container = document.querySelector('#workspace');
  state.profile = null;
  const back = '<a class="profile-back" href="#/students" data-route>← Back to students</a>';
  container.innerHTML = back + '<p role="status">Loading profile…</p>';
  container.setAttribute('aria-busy', 'true');
  try {
    const s = await api('/students/' + id + '?tab=' + tab + '&page=' + page);
    if (view !== state.pendingView || !container.isConnected) return;
    state.profile = s;
    container.innerHTML = `<div class="student-profile">${back}
      ${profileHeader(s)}${profileMetrics(s)}${tabs(s, tab)}
      ${tab === 'overview' ? overview(s) : historyPanel(s, tab)}
      ${tab === 'overview' && can('viewResults') ? '<section class="panel results" data-result-history></section>' : ''}
    </div>`;
    const results = container.querySelector('[data-result-history]');
    if (results) examHistory(results, id);
  } catch (error) {
    if (view !== state.pendingView || !container.isConnected) return;
    state.profile = null;
    container.innerHTML =
      back + '<p role="alert">' + esc(error.message) + '</p>' + button('Try again', 'refresh');
  } finally {
    container.removeAttribute('aria-busy');
  }
}
