// The DOM is re-rendered on page changes. Filters, selections and request
// counters live here so late responses cannot replace a more recent view.
export const state = {
  page: 'dashboard',
  pageNo: 1,
  range: 'month',
  detail: null,
  profile: null,
  profileRoute: null,
  data: null,
  search: '',
  filter: 'Due',
  studentFilter: 'Active',
  teacherSearch: '',
  studentSearch: '',
  roster: { overview: {}, student: {}, fee: {}, choose: {} },

  branding: {},
  passwordPolicy: { admin: 10, teacher: 5 },
  pendingView: 0,
  refreshToken: 0,
  detailToken: 0,
  searchTimer: null,
  saving: false,
};
export const byId = (list, id) => list.find((x) => x._id === id);
export const student = (id) => state.studentById?.get(id);
