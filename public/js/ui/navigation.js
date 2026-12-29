import { $, modal, root, toast } from '../core/dom.js';
import { date, esc } from '../core/format.js';
import { can, visiblePage } from '../core/permissions.js';
import { state } from '../core/state.js';
import { batchesPage } from '../pages/batches.js';
import { fees, loadFees } from '../pages/fees.js';
import { dashboard } from '../pages/overview.js';
import { loadReport, reportsPage } from '../pages/reports.js';
import { settingsPage } from '../pages/settings.js';
import { studentsPage } from '../pages/students.js';
import { teachersPage } from '../pages/teachers.js';
import { accountLabel, brand, defaults } from './branding.js';
import { closeModal, openModal } from './dialogs.js';
import { icon } from './icons.js';

const pages = {
  dashboard: { label: 'Overview', icon: 'dashboard', view: dashboard },
  fees: { label: 'Fee management', shortLabel: 'Fees', icon: 'wallet', view: fees },
  students: { label: 'Students', icon: 'students', view: studentsPage },
  batches: { label: 'Batches', icon: 'batches', view: batchesPage },
  teachers: { label: 'Teachers', icon: 'teacher', view: teachersPage },
  reports: { label: 'Reports', icon: 'reports', view: reportsPage },
  settings: { label: 'Settings', icon: 'settings', view: settingsPage },
};
const primaryPages = ['dashboard', 'fees', 'students'];

function navLinks(secondaryOnly = false) {
  return Object.entries(pages)
    .filter(([key]) => visiblePage(key) && (!secondaryOnly || !primaryPages.includes(key)))
    .map(
      ([key, page]) =>
        `<button class="${primaryPages.includes(key) ? 'primary-link' : 'secondary-link'}${key === state.page ? ' active' : ''}" ${key === state.page ? 'aria-current="page"' : ''} data-action="navigate" data-id="${key}">${icon(page.icon)}${esc(page.shortLabel || page.label)}</button>`,
    )
    .join('');
}

const signOut = () => `<button class="logout" data-action="logout">${icon('logout')}Sign out</button>`;

export function render() {
  if (!state.data) return;
  if (!visiblePage(state.page)) state.page = 'dashboard';
  ++state.pendingView;
  clearTimeout(state.searchTimer);
  root.innerHTML =
    '<div class="shell"><aside class="sidebar">' +
    brand() +
    '<div><div class="nav-title">Workspace</div><nav class="nav">' +
    navLinks() +
    `<button class="more-link${primaryPages.includes(state.page) ? '' : ' active'}" data-action="mobile-menu" aria-haspopup="dialog">${icon('menu')}More</button></nav></div><div class="side-bottom">` +
    accountLabel(state.branding) +
    signOut() +
    '</div></aside><main class="main"><header class="topbar"><div class="crumb">' +
    esc(state.branding.siteName || defaults.siteName) +
    ' ' +
    icon('chevron') +
    ' <strong>' +
    pages[state.page].label +
    '</strong></div><div class="date-label">' +
    icon('calendar') +
    date(state.data.today) +
    '<button type="button" class="button small refresh" data-action="refresh" aria-label="Refresh">' +
    icon('refresh') +
    '<span>Refresh</span></button>' +
    '</div></header><div class="workspace" id="workspace">' +
    pages[state.page].view() +
    '</div></main></div>';
  if (state.page === 'fees' || (state.page === 'dashboard' && can('totals'))) loadFees();
  if (state.page === 'reports') loadReport();
}

export function showMobileMenu() {
  openModal(
    'More',
    '<div class="dialog-body mobile-menu">' +
      accountLabel(state.branding) +
      '<nav class="nav">' +
      navLinks(true) +
      '</nav>' +
      signOut() +
      '</div>',
  );
}

export function navigate(action, id) {
  toast.hidden = true;
  if (modal.open) closeModal();
  state.page = action === 'view-dues' ? 'fees' : id;
  state.pageNo = 1;
  if (state.page === 'fees') {
    state.filter = 'Due';
    state.roster.fee = action === 'view-dues' ? { ...state.roster.overview } : {};
    state.search = '';
  }
  render();
  window.scrollTo(0, 0);
}

export function openBatchList(action, id) {
  const fees = action === 'batch-fees';
  state.roster[fees ? 'fee' : 'student'] = { batchId: id };
  state.page = fees ? 'fees' : 'students';
  state.pageNo = 1;
  if (fees) {
    state.filter = 'All';
    state.search = '';
  } else {
    state.studentFilter = 'Active';
    state.studentSearch = '';
  }
  render();
  window.scrollTo(0, 0);
}

export async function showPage(id) {
  state.pageNo = Number(id);
  if (state.page === 'dashboard') {
    await loadFees();
    $('.due-heading')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  render();
  window.scrollTo(0, 0);
}
