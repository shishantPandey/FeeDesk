import { state } from './state.js';
import { can, visiblePage } from './permissions.js';

const pages = ['dashboard', 'fees', 'students', 'batches', 'teachers', 'exams', 'reports', 'settings'];

export function profilePath(id, tab = 'overview', page = 1) {
  return '#/students/' + id + (tab === 'overview' ? '' : '/' + tab) + (page > 1 ? '/' + page : '');
}

export function readRoute() {
  const path = location.hash.slice(2);
  const match = /^students\/([a-f0-9]{24})(?:\/(overview|fees|payments|activity)(?:\/(\d+))?)?$/i.exec(
    path,
  );
  state.profileRoute = null;
  if (match && can('students')) {
    state.page = 'students';
    const tab = can('fees') ? match[2]?.toLowerCase() || 'overview' : 'overview';
    state.profileRoute = { id: match[1].toLowerCase(), tab, page: Number(match[3]) || 1 };
  } else {
    state.page = pages.includes(path) && visiblePage(path) ? path : 'dashboard';
  }
  const hash = state.profileRoute
    ? profilePath(state.profileRoute.id, state.profileRoute.tab, state.profileRoute.page)
    : '#/' + state.page;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

// Store only pagination and navigation metadata in browser history. Search text
// and batch filters stay in memory and are cleared at sign-out.
export function pushRoute(hash) {
  history.replaceState({ ...history.state, pageNo: state.pageNo, scroll: scrollY }, '');
  const listPage = state.profileRoute ? history.state?.listPage || 1 : state.pageNo;
  const pageNo = state.profileRoute && hash === '#/students' ? listPage : 1;
  if (location.hash !== hash) history.pushState({ pageNo, listPage }, '', hash);
  state.pageNo = pageNo;
  readRoute();
}

export function clearRoute() {
  state.profile = state.profileRoute = null;
  state.pageNo = 1;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}
