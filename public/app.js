'use strict';
const $ = (s) => document.querySelector(s);
const root = $('#root'),
  modal = $('#modal'),
  body = $('#modal-content'),
  toast = $('#toast');
const state = {
  page: 'dashboard',
  pageNo: 1,
  range: 'month',
  detail: null,
  history: 'Periods',
  data: null,
  search: '',
  filter: 'Due',
  studentFilter: 'Active',
  teacherSearch: '',
  studentSearch: '',
  roster: { overview: {}, student: {}, fee: {}, choose: {} },
};
const paths = {
  settings:
    '<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  reports: '<path d="M3 3v18h18M8 16v-5m5 5V5m5 11V8"/>',
  dashboard:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  wallet:
    '<path d="M19 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2H5a2 2 0 0 1 0-4"/><path d="M21 12h-5a2 2 0 0 0 0 4h5"/>',
  students:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  teacher: '<path d="M3 4h18v12H3zM8 20h8M12 16v4M8 8h8M8 12h5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h5M9 13h6M9 17h6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  edit: '<path d="m14 5 5 5M4 20h4L20 8l-4-4L4 16z"/>',
  batches: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11M16 9v11"/>',
};
const icon = (name) =>
  '<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
  (paths[name] || '') +
  '</svg></span>';
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const money = (p) => currency.format((p || 0) / 100).replace(/\.00$/, '');
const date = (s) =>
  s
    ? new Date(s.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '—';
const period = (c) => date(c.start) + ' – ' + date(c.end);
const initials = (s) =>
  esc(
    (s || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase())
      .join(''),
  );
const byId = (list, id) => list.find((x) => x._id === id);
const student = (id) => state.studentById?.get(id);
const balance = (c) => c.balancePaise;
const countText = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
const activeFee = (s) =>
  money(s.monthlyFeePaise) +
  (s.customFeePaise != null ? '<small class="custom-rate">Custom rate</small>' : '');
const feeKey = (c) => c.studentId + '|' + c.start;
let pendingView = 0,
  saving = false,
  searchTimer,
  refreshToken = 0,
  detailToken = 0;
const defaults = { siteName: 'FeeDesk', subtitle: 'Coaching manager', displayName: 'Administrator' };
let branding = {};
let passwordPolicy = { admin: 10, teacher: 5 };
function setBranding(settings = {}) {
  branding = settings;
  document.title =
    (settings.siteName || defaults.siteName) + ' — ' + (settings.subtitle || 'Coaching fee manager');
}
function brand(settings = branding) {
  const name = settings.siteName || defaults.siteName;
  const mark = settings.logo
    ? `<img class="site-logo" src="${esc(settings.logo)}" alt="">`
    : `<div class="brand-mark">${esc(Array.from(name)[0].toUpperCase())}</div>`;
  return `<div class="brand">${mark}<div class="brand-name"><span class="brand-title${name.length > 12 ? ' extended' : ''}">${esc(name)}</span><small>${esc(settings.subtitle || defaults.subtitle)}</small></div></div>`;
}
const isAdmin = () => state.data?.user.role === 'admin';
const can = (key) => isAdmin() || state.data?.user.permissions.includes(key);
const actions = {
  'add-student': 'addStudent',
  'edit-student': 'edit',
  'archive-student': 'archive',
  transfer: 'transfer',
  'choose-student': 'payments',
  pay: 'payments',
  waive: 'waive',
  correct: 'correct',
  refund: 'refund',
  'add-teacher': 'addTeacher',
  'edit-teacher': 'admin',
  'batch-students': 'students',
  'batch-fees': 'totals',
  'add-batch': 'batches',
  'edit-batch': 'batches',
  'delete-batch': 'batches',
};
const visiblePage = (key) =>
  ['dashboard', 'settings'].includes(key) ||
  can({ fees: 'totals', reports: 'totals', teachers: 'addTeacher' }[key] || key);
function accountLabel(settings) {
  const name = !isAdmin() ? state.data.user.name : settings.displayName || defaults.displayName;
  return `<div class="user"><div class="avatar">${initials(name)}</div><div><strong>${esc(name)}</strong><small>${isAdmin() ? 'Admin' : 'Teacher'} account</small></div></div>`;
}
const button = (label, action, opts = {}) =>
  actions[action] && !can(actions[action])
    ? ''
    : '<button type="button" class="button ' +
      (opts.primary ? 'primary ' : '') +
      (opts.small ? 'small ' : '') +
      (opts.extra || '') +
      '" data-action="' +
      esc(action) +
      '" ' +
      (opts.id ? 'data-id="' + esc(opts.id) + '"' : '') +
      '>' +
      (opts.icon ? icon(opts.icon) : '') +
      esc(label) +
      '</button>';
const empty = (title, desc, action = '') =>
  '<div class="empty"><div class="empty-icon">' +
  icon('file') +
  '</div><h3>' +
  esc(title) +
  '</h3><p>' +
  esc(desc) +
  '</p>' +
  action +
  '</div>';
const status = (c) =>
  '<span class="status ' +
  esc(c.status.toLowerCase()) +
  '">' +
  esc(
    c.status === 'Future'
      ? 'Not due yet'
      : !c.amountPaise
        ? 'No fee'
        : c.status === 'Paid' && c.waivedPaise
          ? 'Settled'
          : c.status,
  ) +
  (c.paidPaise > 0 && balance(c) > 0 ? ' · Part paid' : '') +
  '</span>';
const person = (s, sub, roll = s?.rollNumber) =>
  '<div class="person"><div class="avatar">' +
  initials(s?.name) +
  '</div><div><strong>' +
  esc(s?.name || 'Unknown student') +
  '</strong><small>' +
  (roll ? '<span class="roll-tag">Roll ' + esc(roll) + '</span> · ' : '') +
  esc(sub || s?.batch || s?.studentCode || '') +
  '</small></div></div>';
let toastTimer;
function notify(message, error = false) {
  toast.textContent = message;
  toast.className = 'toast' + (error ? ' error' : '');
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), error ? 4500 : 2200);
}
async function api(path, method = 'GET', payload) {
  const response = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-FeeDesk': '1' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const result = await response.json().catch(() => {
    throw Error('Server response could not be read.');
  });
  if (!response.ok) {
    if (response.status === 401 && path != '/login') {
      closeModal();
      showAuth(false);
    }
    throw Object.assign(Error(result.error || 'Request failed.'), { status: response.status });
  }
  return result;
}
async function refresh() {
  const token = ++refreshToken;
  const data = await api('/data');
  if (!data.user) throw Error('Restart the FeeDesk server to load the updated application.');
  if (token !== refreshToken) return false;
  state.data = data;
  setBranding(data.settings);
  for (const [scope, f] of Object.entries(state.roster)) {
    if (f.batchId && !byId(data.batches, f.batchId)) state.roster[scope] = {};
  }
  state.studentById = new Map(data.students.map((s) => [s._id, s]));
  return true;
}
async function reloadView() {
  if (await refresh()) render();
}
async function start() {
  try {
    const auth = await api('/auth');
    passwordPolicy = auth.passwordPolicy || passwordPolicy;
    setBranding(auth.branding);
    if (auth.authenticated) {
      await refresh();
      render();
    } else showAuth(auth.setupRequired);
  } catch (e) {
    root.innerHTML =
      '<div class="loading-screen"><div class="brand-mark">F</div><h2>Could not connect</h2><p>' +
      esc(e.message) +
      '</p><button class="button" data-action="reload">Try again</button></div>';
  }
}
function showAuth(setup) {
  const { siteName, subtitle, logo } = branding;
  setBranding({ siteName, subtitle, logo });
  ++refreshToken;
  ++pendingView;
  ++detailToken;
  clearTimeout(searchTimer);
  state.data = null;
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
    (setup
      ? 'Create the institute’s only administrator account.'
      : 'Sign in to manage your institute.') +
    '</p>' +
    (setup
      ? '<div class="field"><label for="token">Private setup code</label><input id="token" name="token" required autocomplete="off" placeholder="Code shown in the server terminal"><small>Available only on the server during first-time setup.</small></div>'
      : '') +
    '<div class="field"><label for="username">Username</label><input id="username" name="username" required autocomplete="username" maxlength="40" placeholder="Enter username"></div><div class="field"><label for="password">Password</label><input id="password" type="password" name="password" required maxlength="128" ' +
    (setup
      ? 'minlength="' + passwordPolicy.admin + '" autocomplete="new-password"'
      : 'autocomplete="current-password"') +
    ' placeholder="' +
    (setup ? 'At least ' + passwordPolicy.admin + ' characters' : 'Enter password') +
    '"></div><div class="error-box" id="auth-error" hidden></div><button class="button primary" type="submit">' +
    (setup ? 'Create admin account' : 'Sign in') +
    icon('arrow') +
    '</button><p class="support">Administrators and teachers can sign in with their username.</p></form></div></div>';
}
const pageLabels = {
  dashboard: 'Overview',
  fees: 'Fee management',
  students: 'Students',
  batches: 'Batches',
  teachers: 'Teachers',
  reports: 'Reports',
  settings: 'Settings',
};
const pageIcons = {
  dashboard: 'dashboard',
  fees: 'wallet',
  students: 'students',
  batches: 'batches',
  teachers: 'teacher',
  reports: 'reports',
  settings: 'settings',
};
const primaryPages = ['dashboard', 'fees', 'students'];
function navLinks(secondaryOnly = false) {
  return Object.entries(pageLabels)
    .filter(([key]) => visiblePage(key) && (!secondaryOnly || !primaryPages.includes(key)))
    .map(
      ([key, label]) =>
        `<button class="${primaryPages.includes(key) ? 'primary-link' : 'secondary-link'}${key === state.page ? ' active' : ''}" ${key === state.page ? 'aria-current="page"' : ''} data-action="navigate" data-id="${key}">${icon(pageIcons[key])}${esc(key === 'fees' ? 'Fees' : label)}</button>`,
    )
    .join('');
}
const signOut = () => `<button class="logout" data-action="logout">${icon('logout')}Sign out</button>`;
function render() {
  if (!state.data) return;
  if (!visiblePage(state.page)) state.page = 'dashboard';
  ++pendingView;
  clearTimeout(searchTimer);
  root.innerHTML =
    '<div class="shell"><aside class="sidebar">' +
    brand() +
    '<div><div class="nav-title">Workspace</div><nav class="nav">' +
    navLinks() +
    `<button class="more-link${primaryPages.includes(state.page) ? '' : ' active'}" data-action="mobile-menu" aria-haspopup="dialog">${icon('menu')}More</button></nav></div><div class="side-bottom">` +
    accountLabel(branding) +
    signOut() +
    '</div></aside><main class="main"><header class="topbar"><div class="crumb">' +
    esc(branding.siteName || defaults.siteName) +
    ' ' +
    icon('chevron') +
    ' <strong>' +
    pageLabels[state.page] +
    '</strong></div><div class="date-label">' +
    icon('calendar') +
    date(state.data.today) +
    '<button type="button" class="button small refresh" data-action="refresh" aria-label="Refresh">' +
    icon('refresh') +
    '<span>Refresh</span></button>' +
    '</div></header><div class="workspace" id="workspace">' +
    {
      dashboard,
      fees,
      students: studentsPage,
      teachers: teachersPage,
      batches: batchesPage,
      reports: reportsPage,
      settings: settingsPage,
    }[state.page]() +
    '</div></main></div>';
  if (state.page === 'fees' || (state.page === 'dashboard' && can('totals'))) loadFees();
  if (state.page === 'reports') loadReport();
}
function settingsPreview(settings) {
  return brand(settings) + accountLabel(settings);
}
function settingsPage() {
  const min = isAdmin() ? passwordPolicy.admin : passwordPolicy.teacher;
  return (
    (isAdmin() ? brandingPage() : headline('Settings', 'Signed in as ' + state.data.user.username)) +
    `<form class="panel password-panel" id="password-form"><div class="dialog-body"><h2>Change password</h2>
 ${field('currentPassword', 'Current password', '', 'type="password" required maxlength="128" autocomplete="current-password"')}
 ${field('password', 'New password', '', 'type="password" required minlength="' + min + '" maxlength="128" autocomplete="new-password"', 'At least ' + min + ' characters. Longer passwords are safer.')}
 <div class="error-box" id="password-error" role="alert" hidden></div></div>
 <div class="dialog-actions"><button class="button primary" type="submit">Change password</button></div></form>`
  );
}
function brandingPage() {
  return (
    headline('Settings', 'Leave a field blank to use its default. Your login username stays the same.') +
    `<div class="section-grid settings-grid"><form class="panel" id="settings-form">
    <div class="dialog-body">
    ${field('siteName', 'Website name', branding.siteName || '', 'maxlength="60" placeholder="FeeDesk"')}
    ${field('subtitle', 'Subtitle', branding.subtitle || '', 'maxlength="80" placeholder="Coaching manager"')}
    ${field('displayName', 'Administrator display name', branding.displayName || '', 'maxlength="60" placeholder="Administrator"')}
    <div class="field"><label for="site-logo">Website logo</label>
    <input id="site-logo" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="logo-help">
    <small id="logo-help">For a sharp, uncropped logo, use a 512 × 512 px transparent PNG with a small margin around the design. PNG, JPG or WebP up to 5 MB and 16 megapixels.</small></div>
    ${button('Remove logo', 'remove-logo', { small: true })}
    <div id="form-error" role="alert" class="error-box" hidden></div></div>
    <div class="dialog-actions">${button('Restore defaults', 'reset-settings')}<button class="button primary" type="submit">Save settings</button></div>
    </form><section class="panel cycle-note"><h2>Live preview</h2>
    <div id="brand-preview">${settingsPreview(branding)}</div></section></div>`
  );
}
const logoChanges = new WeakMap();
const logoSize = 192;
function readSettings(form) {
  return Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
}
function previewSettings(form) {
  form.querySelector('#form-error').hidden = true;
  $('#brand-preview').innerHTML = settingsPreview({
    ...readSettings(form),
    logo: logoChanges.get(form)?.preview ?? branding.logo,
  });
}
document.addEventListener('input', (e) => {
  if (e.target.form?.id === 'settings-form') previewSettings(e.target.form);
});
async function matchesImageType(file) {
  if (!file.size || file.size > 5 * 1024 * 1024) return false;
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const starts = (...values) => values.every((value, i) => bytes[i] === value);
  switch (file.type) {
    case 'image/png':
      return /\.png$/i.test(file.name) && starts(137, 80, 78, 71, 13, 10, 26, 10);
    case 'image/jpeg':
      return /\.jpe?g$/i.test(file.name) && starts(255, 216, 255);
    case 'image/webp':
      return (
        /\.webp$/i.test(file.name) &&
        starts(82, 73, 70, 70) &&
        String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
      );
    default:
      return false;
  }
}

async function prepareLogo(file) {
  if (!(await matchesImageType(file))) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 16000000) throw Error();
    const side = logoSize;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const scale = side / Math.max(bitmap.width, bitmap.height);
    const w = bitmap.width * scale,
      h = bitmap.height * scale;
    ctx.drawImage(bitmap, (side - w) / 2, (side - h) / 2, w, h);
    const pixels = ctx.getImageData(0, 0, side, side).data;
    let binary = '';
    for (let i = 0; i < pixels.length; i += 8192)
      binary += String.fromCharCode(...pixels.subarray(i, i + 8192));
    return { preview: canvas.toDataURL('image/png'), payload: { logoPixels: btoa(binary) } };
  } finally {
    bitmap.close();
  }
}
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'site-logo') return;
  const input = e.target,
    form = input.form,
    file = input.files[0];
  if (!file) return;
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = input.disabled = true;
  const job = {};
  logoChanges.set(form, job);
  try {
    const change = await prepareLogo(file);
    if (!form.isConnected || logoChanges.get(form) !== job) return;
    logoChanges.set(form, change);
    previewSettings(form);
  } catch {
    if (!form.isConnected || logoChanges.get(form) !== job) return;
    input.value = '';
    logoChanges.delete(form);
    previewSettings(form);
    const error = form.querySelector('#form-error');
    error.textContent =
      'Choose a readable PNG, JPG or WebP up to 5 MB and 16 megapixels with a matching file extension.';
    error.hidden = false;
  } finally {
    submit.disabled = input.disabled = false;
  }
});
function headline(title, desc, actions = '') {
  return (
    '<div class="pagehead"><div><h1>' +
    esc(title) +
    '</h1><p>' +
    esc(desc) +
    '</p></div><div class="actions">' +
    actions +
    '</div></div>'
  );
}
function metric(label, value, desc, ico, warn = false) {
  return (
    '<div class="metric"><div class="metric-top">' +
    esc(label) +
    '<div class="metric-icon ' +
    (warn ? 'warn' : '') +
    '">' +
    icon(ico) +
    '</div></div><div class="metric-value' +
    (String(value).length > 10 ? ' wide' : '') +
    '">' +
    esc(value) +
    '</div><div class="metric-detail">' +
    esc(desc) +
    '</div></div>'
  );
}

function dashboard() {
  if (!can('totals'))
    return (
      headline('Welcome, ' + state.data.user.name, 'Teacher account') +
      '<section class="panel"><div class="dialog-body">' +
      (state.data.user.permissions.length
        ? 'Select a task or open a section from the menu.'
        : 'Ask your administrator to grant access to tasks. You can change your password in Settings.') +
      '<div class="teacher-tasks">' +
      button('Collect fee', 'choose-student', { primary: true }) +
      button('Add student', 'add-student') +
      button('Add teacher', 'add-teacher') +
      button('Settings', 'navigate', { id: 'settings' }) +
      '</div></div></section>'
    );
  const { metrics: m, recent } = state.data;
  return (
    headline(
      'Overview',
      'A clear view of your institute’s fees.',
      button('Add student', 'add-student', { icon: 'plus' }) +
        button('Collect fee', 'choose-student', { primary: true, icon: 'wallet' }),
    ) +
    `<div class="metrics">
   ${metric('Active students', m.active, countText(state.data.students.length, 'total student'), 'students')}
   ${metric('Collected this month', money(m.net), 'After refunds', 'check')}
   ${metric('Total due', money(m.due), 'All unpaid balances through today', 'wallet', true)}
   ${metric('Students with dues', m.owing, 'Each student counted once', 'students', true)}
   </div>
   <section class="panel"><div class="panel-head due-heading">
   <div><h2>Fees due</h2><p>Highest total due first</p></div>
   <div class="due-actions">${batchFilter('overview')}
   ${button('View all dues', 'view-dues', { small: true, icon: 'arrow' })}</div></div>
   <div id="fee-results" aria-live="polite"><div class="panel-foot">Loading dues…</div></div></section>
   <div class="section-grid"><section class="panel"><div class="panel-head"><div><h2>Recent payments</h2><p>Latest collections before refunds</p></div></div>
   ${
     recent.length
       ? recent
           .map(
             (
               x,
             ) => `<div class="recent-row"><div class="recent-person">${person(student(x.studentId), date(x.date) + ' · ' + x.method)}${actorLine('Collected', x)}</div>
     <strong>${money(x.amountPaise)}</strong>${button('History', 'payment-history', { id: x.studentId, small: true })}</div>`,
           )
           .join('')
       : empty('No payments yet', 'Your latest collections will appear here.')
   }
   </section>
   <section class="panel cycle-note"><h2>Fee periods</h2><p>Fees are due from the start of each monthly period. Any unpaid amount stays in Total due until paid or waived.</p>
   <div class="notice">Enter a payment amount to cover the oldest dues first, or select individual months.</div>
   ${button('View reports', 'navigate', { id: 'reports', icon: 'reports' })}</section></div>`
  );
}
function tabs(items, active, action) {
  return (
    '<div class="tabs">' +
    items
      .map(
        (i) =>
          '<button class="' +
          (i === active ? 'active' : '') +
          '" data-action="' +
          action +
          '" data-id="' +
          esc(i) +
          '">' +
          esc(i) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}
function searchbox(value, placeholder, id) {
  return (
    '<label class="searchbox">' +
    icon('search') +
    '<input id="' +
    id +
    '" value="' +
    esc(value) +
    '" placeholder="' +
    esc(placeholder) +
    '" aria-label="' +
    esc(placeholder) +
    '"></label>'
  );
}

function pager(count, page = state.pageNo, size = 25, action = 'page') {
  const pages = Math.ceil(count / size);
  if (pages < 2) return '';
  return `<div class="pager">${page > 1 ? button('Previous', action, { id: String(page - 1), small: true }) : ''}
 <span>${page} of ${pages}</span>${page < pages ? button('Next', action, { id: String(page + 1), small: true }) : ''}</div>`;
}
function portion(list) {
  state.pageNo = Math.min(Math.ceil(list.length / 25) || 1, state.pageNo);
  return list.slice((state.pageNo - 1) * 25, state.pageNo * 25);
}
function batchFilter(scope) {
  const { batchId = '' } = state.roster[scope];
  return `<label>Batch<select id="${scope}-batch" data-batch-filter="${scope}">
 <option value="">All batches</option>
 ${state.data.batches.map((b) => `<option value="${esc(b._id)}" ${b._id === batchId ? 'selected' : ''}>${esc(b.name)}${b.batchClass ? ' · Class ' + esc(b.batchClass) : ''}</option>`).join('')}
 </select></label>`;
}
function rosterFilters(scope, search) {
  const { rollNumber = '' } = state.roster[scope];
  return `<div class="roster-filters">
 ${batchFilter(scope)}
 <label>Roll no.<input id="${scope}-roll" data-roll-filter="${scope}" type="search" inputmode="numeric" placeholder="All" value="${esc(rollNumber)}" autocomplete="off"></label>
 ${searchbox(search, 'Name, ID or phone', scope + '-search')}
 </div>`;
}
function rosterMatch(s, scope) {
  const { batchId, rollNumber } = state.roster[scope];
  return (!batchId || s.batchId === batchId) && (!rollNumber || s.rollNumber === Number(rollNumber));
}
function rosterOrder(a, b) {
  return (
    (a.batch || '').localeCompare(b.batch || '', undefined, { numeric: true }) ||
    a.rollNumber - b.rollNumber
  );
}
function refreshRoster(scope) {
  if (scope === 'choose') {
    studentChoices($('#choose-search').value);
    return;
  }
  state.pageNo = 1;
  if (scope === 'fee' || scope === 'overview') {
    clearTimeout(searchTimer);
    loadFees();
  } else listResults();
}
function studentFeeRows(groups) {
  if (!groups.length)
    return state.page === 'dashboard'
      ? empty('No fees due', 'There are no unpaid balances for this selection.')
      : empty('No matching periods', 'Try changing the filters or search.');
  return groups
    .map(({ studentId, periods, billed, paid, waived, total }) => {
      const s = student(studentId);
      const first = periods[0];
      const multiple = periods.some((c) => c.batchId !== first.batchId);
      const info = multiple ? 'Multiple batches' : first.batch;
      const action =
        total > 0 && can('payments')
          ? button('Collect', 'pay', { id: studentId, small: true, primary: true })
          : button('History', 'student-detail', { id: studentId, small: true });
      return `<div class="fee-group">
      <div class="fee-summary">
        ${person(s, info, multiple ? null : first.rollNumber)}
        <div><small>Billed</small><b>${money(billed)}</b></div>
        <div><small>Paid</small><b>${money(paid)}</b>${waived ? `<small>${money(waived)} waived</small>` : ''}</div>
        <div><small>Total due</small><b class="${total ? 'balance' : ''}">${money(total)}</b></div>
        <button type="button" class="button small month-toggle" data-action="toggle-months"
          aria-expanded="false" aria-controls="months-${esc(studentId)}">${countText(periods.length, 'month')} ${icon('chevron')}</button>
        ${action}
      </div>
      <div class="fee-months" id="months-${esc(studentId)}" hidden>${periods.map(periodCard).join('')}</div>
    </div>`;
    })
    .join('');
}
function fees() {
  return (
    headline(
      'Fee management',
      'Select the month count next to a student to see individual fee periods.',
      button('Collect fee', 'choose-student', { primary: true, icon: 'wallet' }),
    ) +
    `<section class="panel"><div class="toolbar">
 ${rosterFilters('fee', state.search)}
 ${tabs(['All', 'Paid', 'Due'], state.filter, 'fee-filter')}
 </div><div id="fee-results" aria-live="polite"><div class="panel-foot">Loading periods…</div></div></section>`
  );
}
// Older servers may page by month or return unsorted student groups.
// Combine their pages before ranking students for the overview.
async function loadFees() {
  const token = ++pendingView;
  try {
    const overview = state.page === 'dashboard';
    const q = new URLSearchParams(
      overview
        ? {
            view: 'overview',
            filter: 'Due',
            group: 'student',
            page: state.pageNo,
            ...state.roster.overview,
          }
        : {
            q: state.search,
            group: 'student',
            filter: state.filter,
            page: state.pageNo,
            ...state.roster.fee,
          },
    );
    const data = await api('/fees?' + q);
    if (token !== pendingView) return;
    state.pageNo = data.page;
    $('#fee-results').innerHTML =
      (!overview &&
      data.count &&
      (state.filter === 'Due' || state.roster.fee.batchId || state.roster.fee.rollNumber)
        ? `<div class="fee-totals"><span>Billed <b>${money(data.billed)}</b></span><span>Paid <b>${money(data.paid)}</b></span><span>Waived <b>${money(data.waived)}</b></span><span>Total due <b>${money(data.total)}</b></span></div>`
        : '') +
      studentFeeRows(data.rows) +
      `<div class="panel-foot">${countText(data.count, 'student')} · ${money(data.total)} due through today ${pager(data.count, data.page, data.pageSize)}</div>`;
  } catch (e) {
    if (token === pendingView)
      $('#fee-results').innerHTML = empty('Could not load fees', e.message, button('Retry', 'refresh'));
  }
}
function studentRows() {
  let q = state.studentSearch.trim().toLowerCase();
  return state.data.students
    .filter(
      (s) =>
        rosterMatch(s, 'student') &&
        (s.name + ' ' + s.studentCode + ' ' + s.batch + ' ' + s.phone + ' ' + s.guardian)
          .toLowerCase()
          .includes(q) &&
        (state.studentFilter === 'All' ||
          (state.studentFilter === 'Archived' ? !!s.archivedAt : !s.archivedAt)),
    )
    .sort(rosterOrder);
}
function studentTable(list) {
  if (!list.length)
    return empty(
      'No students found',
      'Check the batch, roll number or search, or add a student.',
      button('Add student', 'add-student', { icon: 'plus', primary: true }),
    );
  return (
    '<div class="table-scroll student-table"><table><thead><tr><th>Student</th><th>Batch</th><th>Joining date</th><th>Monthly fee</th><th>Total due</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
    list
      .map(
        (s) =>
          '<tr><td>' +
          person(s, s.studentCode) +
          '</td><td>' +
          esc(s.batch || '—') +
          '</td><td>' +
          date(s.joiningDate) +
          '</td><td class="money">' +
          activeFee(s) +
          '</td><td class="money ' +
          (s.total > 0 ? 'balance' : '') +
          '">' +
          (can('fees') ? money(s.total) : '—') +
          '</td><td><span class="status ' +
          (s.archivedAt ? '' : 'active') +
          '">' +
          (s.archivedAt ? 'Archived' : 'Active') +
          '</span></td><td>' +
          (!s.archivedAt || s.total
            ? button('Collect', 'pay', { id: s._id, small: true, primary: true }) + ' '
            : '') +
          button('View details', 'student-detail', {
            id: s._id,
            small: true,
            icon: 'chevron',
          }) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'
  );
}
function studentsPage() {
  return (
    headline(
      'Students',
      can('fees')
        ? 'Manage student details and view each student’s fee history.'
        : 'Find students by batch, roll number or name.',
      button('Add student', 'add-student', { icon: 'plus', primary: true }),
    ) +
    '<section class="panel"><div class="toolbar">' +
    rosterFilters('student', state.studentSearch) +
    tabs(['Active', 'Archived', 'All'], state.studentFilter, 'student-filter') +
    '</div><div id="student-results">' +
    studentTable(portion(studentRows())) +
    '</div><div class="panel-foot" id="result-count">' +
    countText(studentRows().length, 'student') +
    pager(studentRows().length) +
    '</div></section>'
  );
}
function teacherRows() {
  let q = state.teacherSearch.toLowerCase();
  return state.data.teachers.filter((t) =>
    (t.name + ' ' + (t.username || '') + ' ' + t.subject + ' ' + t.phone + ' ' + t.email)
      .toLowerCase()
      .includes(q),
  );
}
function teacherTable(list) {
  if (!list.length)
    return empty(
      'No teachers found',
      'Add teachers to keep their contact details and subjects organized.',
      button('Add teacher', 'add-teacher', { icon: 'plus', primary: true }),
    );
  return (
    '<div class="table-scroll teacher-table"><table><thead><tr><th>Teacher</th><th>Subject</th><th>Phone</th><th>Email</th><th>Action</th></tr></thead><tbody>' +
    list
      .map(
        (t) =>
          '<tr><td>' +
          person(
            t,
            t.username ? '@' + t.username + (t.enabled === false ? ' · Disabled' : '') : 'No login',
          ) +
          '</td><td>' +
          esc(t.subject || '—') +
          '</td><td>' +
          esc(t.phone || '—') +
          '</td><td>' +
          esc(t.email || '—') +
          '</td><td>' +
          button('Edit access', 'edit-teacher', {
            id: t._id,
            small: true,
            icon: 'edit',
          }) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>'
  );
}
function teachersPage() {
  if (!isAdmin())
    return headline(
      'Teachers',
      'New teachers start without permissions. An administrator can grant access.',
      button('Add teacher', 'add-teacher', { primary: true }),
    );
  return (
    headline(
      'Teachers',
      'Manage teacher accounts and permissions.',
      button('Add teacher', 'add-teacher', { icon: 'plus', primary: true }),
    ) +
    '<section class="panel"><div class="toolbar">' +
    searchbox(state.teacherSearch, 'Name, username or subject', 'teacher-search') +
    '</div><div id="teacher-results">' +
    teacherTable(portion(teacherRows())) +
    '</div><div class="panel-foot" id="result-count">' +
    countText(teacherRows().length, 'teacher') +
    pager(teacherRows().length) +
    '</div></section>'
  );
}
// Decimal text fields keep normal scrolling and never step a fee on wheel or arrow input.
const moneyInput = (digits = 11) =>
  'type="text" inputmode="decimal" pattern="[0-9]{1,' +
  digits +
  '}([.][0-9]{1,2})?" title="Enter rupees with up to two decimal places"';
function field(name, label, value = '', attrs = '', help = '', full = false) {
  return (
    '<div class="field ' +
    (full ? 'full' : '') +
    '"><label for="f-' +
    name +
    '">' +
    esc(label) +
    '</label><input id="f-' +
    name +
    '" name="' +
    name +
    '" value="' +
    esc(value) +
    '" ' +
    attrs +
    '>' +
    (help ? '<small>' + esc(help) + '</small>' : '') +
    '</div>'
  );
}
function openModal(title, content, actions = '') {
  modal.classList.toggle('long-title', String(title).length > 45);
  body.innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(title) +
    '</h2><button class="close" data-action="close" aria-label="Close">' +
    icon('x') +
    '</button></div>' +
    content +
    actions;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function closeModal() {
  if (modal.open) modal.close();
  body.replaceChildren();
  state.detail = null;
  ++detailToken;
}
function modalForm(title, type, id, fields, submitLabel, extra = '') {
  openModal(
    title,
    '<form id="modal-form" data-type="' +
      type +
      '" data-id="' +
      esc(id || '') +
      '"><div class="dialog-body"><div class="form-grid">' +
      fields +
      '</div><div id="form-error" class="error-box" hidden></div></div><div class="dialog-actions">' +
      extra +
      button('Cancel', 'close') +
      '<button type="submit" class="button primary">' +
      esc(submitLabel) +
      '</button></div></form>',
  );
}
function batchesPage() {
  const list = state.data.batches || [];
  if (!list.length)
    return (
      headline(
        'Batches',
        'Create fee batches and view active student enrolments.',
        button('Add batch', 'add-batch', { icon: 'plus', primary: true }),
      ) +
      '<section class="panel">' +
      empty(
        'No batches yet',
        'Create a batch before admitting students.',
        button('Create batch', 'add-batch', { icon: 'plus', primary: true }),
      ) +
      '</section>'
    );
  return (
    headline(
      'Batches',
      'Manage unique batch names, classes and monthly fees.',
      button('Add batch', 'add-batch', { icon: 'plus', primary: true }),
    ) +
    '<section class="panel"><div class="table-scroll batch-table"><table><thead><tr><th>Batch name</th><th>Class</th><th>Monthly fee</th><th>Active students</th><th>Action</th></tr></thead><tbody>' +
    portion(list)
      .map(
        (b) =>
          '<tr><td><strong>' +
          esc(b.name) +
          '</strong><small class="batch-id">' +
          esc(b._id) +
          '</small></td><td>' +
          esc(
            b.batchClass
              ? b.batchClass +
                  (b.batchClass === '1'
                    ? 'st'
                    : b.batchClass === '2'
                      ? 'nd'
                      : b.batchClass === '3'
                        ? 'rd'
                        : 'th') +
                  ' class'
              : '—',
          ) +
          '</td><td class="money">' +
          money(b.monthlyFeePaise) +
          '</td><td>' +
          (can('students')
            ? button(String(b.activeStudentCount), 'batch-students', { id: b._id, small: true })
            : String(b.activeStudentCount)) +
          '</td><td><div class="table-actions">' +
          button('View fees', 'batch-fees', { id: b._id, small: true, icon: 'wallet' }) +
          button('Edit', 'edit-batch', {
            id: b._id,
            small: true,
            icon: 'edit',
          }) +
          (b.hasHistory
            ? ''
            : button('Delete', 'delete-batch', {
                id: b._id,
                small: true,
                extra: 'danger',
              })) +
          '</div></td></tr>',
      )
      .join('') +
    '</tbody></table></div><div class="panel-foot">' +
    list.length +
    (list.length === 1 ? ' batch' : ' batches') +
    pager(list.length) +
    '</div></section>'
  );
}
function batchForm(id) {
  const batch = id ? byId(state.data.batches, id) : null;
  const classOptions =
    '<option value="">Select class</option>' +
    Array.from({ length: 12 }, (_, i) => i + 1)
      .map(
        (n) =>
          '<option value="' +
          n +
          '" ' +
          (batch?.batchClass === String(n) ? 'selected' : '') +
          '>' +
          n +
          (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th') +
          ' class</option>',
      )
      .join('');
  modalForm(
    batch ? 'Edit batch' : 'Add batch',
    'batch',
    id,
    field(
      'name',
      'Unique batch name',
      batch?.name || '',
      'required maxlength="80" placeholder="e.g. PCM Morning"',
      '',
      true,
    ) +
      '<div class="field full"><label for="f-batchClass">Class</label><select id="f-batchClass" name="batchClass" required>' +
      classOptions +
      '</select></div>' +
      field(
        'monthlyFee',
        'Monthly fee (₹)',
        batch ? batch.monthlyFeePaise / 100 : '',
        moneyInput(7) + ' required placeholder="2500"',
        'Existing bills, advances and individual rates stay unchanged.',
        true,
      ),
    batch ? 'Save changes' : 'Create batch',
    batch && !batch.hasHistory ? button('Delete batch', 'delete-batch', { id, extra: 'danger' }) : '',
  );
}
function teacherForm(id) {
  const t = id ? byId(state.data.teachers, id) : null;
  modalForm(
    t ? 'Edit teacher' : 'Add teacher',
    'teacher',
    id,
    field('name', 'Full name', t?.name || '', 'required maxlength="120"', '', true) +
      field(
        'username',
        'Username',
        t?.username || '',
        'required minlength="3" maxlength="40" pattern="[A-Za-z0-9_.\\-]{3,40}" autocomplete="off"',
        'Unique across all accounts.',
      ) +
      field(
        'password',
        t?.username ? 'Reset password' : 'Password',
        '',
        'type="password" minlength="' +
          passwordPolicy.teacher +
          '" maxlength="128" autocomplete="new-password" ' +
          (t?.username ? '' : 'required'),
        t?.username
          ? 'Leave blank to keep the current password.'
          : 'At least ' + passwordPolicy.teacher + ' characters.',
      ) +
      (isAdmin()
        ? `<div class="full access-options"><label><input type="checkbox" name="enabled" ${t?.enabled === false ? '' : 'checked'}> Allow sign-in</label>
      <h3>Teacher permissions</h3><small>Fee actions include student and payment history. Totals include reports and fee history. Student changes include viewing students.</small>
      <div>${Object.entries(state.data.permissions)
        .map(
          ([key, label]) =>
            `<label><input type="checkbox" name="permissions" value="${key}" ${t?.permissions?.includes(key) ? 'checked' : ''}> ${esc(label)}</label>`,
        )
        .join('')}</div></div>`
        : '') +
      field('subject', 'Subject (optional)', t?.subject || '', 'maxlength="80"') +
      field('phone', 'Phone number (optional)', t?.phone || '', 'type="tel" maxlength="30"') +
      field('email', 'Email (optional)', t?.email || '', 'type="email" maxlength="100"', '', true),
    t ? 'Save changes' : 'Add teacher',
    t ? button('Remove', 'remove-teacher', { id, extra: 'danger' }) : '',
  );
}

function batchSelect(exclude = '') {
  const batches = state.data.batches.filter((b) => b._id !== exclude);
  return `<div class="field full"><label for="f-batchId">${exclude ? 'New batch' : 'Batch'}</label>
 <select id="f-batchId" name="batchId" required><option value="">Select a batch</option>
 ${batches.map((b) => `<option value="${esc(b._id)}">${esc(b.name)} · Class ${esc(b.batchClass || '—')} · ${money(b.monthlyFeePaise)}</option>`).join('')}</select></div>`;
}
function rateFields(s) {
  const custom = s?.customFeePaise != null;
  return `<div class="full rate-options">
 <div class="rate-summary"><span>Batch fee</span><strong id="batch-rate">—</strong></div>
 <label class="tick"><input type="checkbox" id="custom-toggle" ${custom ? 'checked' : ''}> Set custom monthly fee</label>
 <div id="rate-field" ${custom ? '' : 'hidden'}>
 ${field('customFee', 'Custom monthly fee (₹)', custom ? s.customFeePaise / 100 : '', moneyInput(7) + ' placeholder="Enter amount"')}
 </div><div id="rate-info" aria-live="polite"></div>
 <small>${s ? 'Changes start with the next unbilled month. Use a waiver to reduce an existing bill.' : 'This rate applies from the joining date, including backdated periods.'}</small></div>`;
}
function ratePreview() {
  const form = $('#modal-form');
  if (!form || !$('#custom-toggle')) return;
  const s = student(form.dataset.id);
  const batch = byId(state.data.batches, s?.batchId || $('#f-batchId')?.value);
  const checked = $('#custom-toggle').checked,
    input = $('#f-customFee');
  $('#rate-field').hidden = !checked;
  input.disabled = !checked;
  input.required = checked;
  $('#batch-rate').textContent = batch ? money(batch.monthlyFeePaise) : 'Select a batch';
  const standard = batch?.monthlyFeePaise || 0;
  const rate = checked ? Math.round(parseFloat(input.value) * 100) : standard;
  input.setCustomValidity(
    checked && batch && rate > standard && rate !== s?.customFeePaise
      ? 'Enter a fee up to ' + money(standard)
      : '',
  );
  $('#rate-info').textContent =
    !batch || !Number.isFinite(rate)
      ? ''
      : `Monthly fee ${money(rate)} · Discount ${money(Math.max(0, standard - rate))}`;
}
function studentForm(id) {
  const s = id ? student(id) : null;
  if (!s && !state.data.batches.length) {
    openModal(
      'Add student',
      empty(
        'Create a batch first',
        'Students need a batch to calculate their monthly fee.',
        button('Create batch', 'add-batch', { primary: true }),
      ),
    );
    return;
  }
  modalForm(
    s ? 'Edit student' : 'Add student',
    'student',
    id,
    field(
      'name',
      'Full name',
      s?.name || '',
      'required maxlength="120" placeholder="Student name"',
      '',
      true,
    ) +
      field('guardian', 'Parent / guardian (optional)', s?.guardian || '', 'maxlength="120"') +
      field('phone', 'Phone number (optional)', s?.phone || '', 'type="tel" maxlength="30"') +
      (s
        ? field('batch', 'Batch', s.batch, 'readonly') +
          field('joiningDate', 'Joining date', s.joiningDate, 'readonly')
        : batchSelect() +
          field(
            'joiningDate',
            'Joining date',
            state.data.today,
            `type="date" min="1900-01-01" max="${state.data.today}" required`,
            'Each month starts on this day.',
            true,
          )) +
      (s?.archivedAt ? '' : rateFields(s)),
    s ? 'Save changes' : 'Add student',
  );
  if (!s && state.page === 'students' && state.roster.student.batchId)
    $('#f-batchId').value = state.roster.student.batchId;
  ratePreview();
}
function transferForm(s) {
  const choices =
    s.customFeePaise == null
      ? ''
      : `<div class="full"><label class="tick"><input type="radio" name="rate" value="batch" checked>Use new batch fee</label>
 <label class="tick"><input type="radio" name="rate" value="keep">Keep custom fee of ${money(s.customFeePaise)}</label></div>`;
  modalForm(
    'Transfer student',
    'transfer',
    s._id,
    `<div class="full">${person(s, s.batch + ' · ' + money(s.monthlyFeePaise) + ' monthly')}</div>` +
      (state.data.batches.length > 1
        ? batchSelect(s.batchId)
        : '<div class="full notice">Create another batch before transferring this student.</div>') +
      choices +
      '<div class="full notice">New pricing starts with the next unbilled period. Existing dues, advances and the original joining day stay unchanged.</div>',
    'Transfer student',
  );
  if (state.data.batches.length < 2) $('#modal-form [type="submit"]').disabled = true;
}
function chooseStudent() {
  if (!state.data.students.length) {
    studentForm();
    return;
  }
  state.roster.choose = state.page === 'fees' ? { ...state.roster.fee } : {};
  openModal(
    'Collect fee',
    `<div class="dialog-body">${rosterFilters('choose', '')}
 <div id="choices"></div></div>`,
  );
  studentChoices('');
  $('#choose-search').focus();
}
function studentChoices(q, limit = 25) {
  const choices = state.data.students
    .filter(
      (s) =>
        rosterMatch(s, 'choose') &&
        (!s.archivedAt || s.total > 0) &&
        [s.name, s.studentCode, s.phone, s.batch]
          .join(' ')
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort(rosterOrder);
  $('#choices').innerHTML =
    choices
      .slice(0, limit)
      .map(
        (s) => `<div class="recent-row">${person(s, s.studentCode + ' · ' + s.batch)}
 <strong>${s.total ? money(s.total) : 'Advance'}</strong>${button('Select', 'pay', { id: s._id, small: true })}</div>`,
      )
      .join('') +
    (choices.length > limit
      ? button('Show more students', 'more-choices', { id: String(limit + 25), small: true })
      : choices.length
        ? ''
        : empty('No matching students', 'Check the current batch, roll number or name.'));
}

async function loadDetail(id, months = 12) {
  const token = ++detailToken;
  const data = await api('/students/' + id + '?months=' + months);
  if (token !== detailToken || !state.data) throw Object.assign(Error(), { cancelled: true });
  state.detail = data;
  return data;
}
const sumBy = (items, fn) => items.reduce((n, x) => n + fn(x), 0);
const remaining = (p) => p.amountPaise - sumBy(p.refunds, (r) => r.amountPaise);
const summaryLine = (
  s,
  label,
  value,
) => `<div class="summary-line">${person(s, s.studentCode + ' · ' + s.batch)}
 <div><small>${esc(label)}</small><strong>${esc(value)}</strong></div></div>`;
function periodCard(c) {
  return `<article class="history-entry"><div class="history-row"><strong>${period(c)}</strong>${status(c)}</div>
 <p class="muted">${esc(c.batch)} · Fee ${money(c.amountPaise)} · Paid ${money(c.paidPaise)}${c.waivedPaise ? ' · Waived ' + money(c.waivedPaise) : ''}</p>
 <div class="history-row"><b>Balance ${money(c.balancePaise)}</b>
 <div class="actions">${
   c.balancePaise > 0
     ? (c.status === 'Due' ? button('Waive', 'waive', { id: c.start, small: true }) : '') +
       button('Collect', 'pay', { id: feeKey(c), small: true, primary: true })
     : ''
 }</div></div></article>`;
}
function splitText(splits) {
  return splits.map((x) => date(x.start) + ' · ' + money(x.amountPaise)).join(' / ');
}
const actorName = (actor) => (actor ? actor.name + ' (@' + actor.username + ')' : 'Not recorded');
const actorLine = (action, entry) =>
  isAdmin()
    ? `<p class="actor-line">${entry.actor ? action + ' by ' + esc(actorName(entry.actor)) : 'Staff member not recorded'}</p>`
    : '';
const reasonLine = (entry) => (entry.reason ? '<br>' + esc(entry.reason) : '');
function paymentCard(p) {
  return `<article class="history-entry"><div class="history-row"><b>${date(p.date)} · ${esc(p.method)}</b>
 <strong>${money(p.amountPaise)}</strong></div>
 ${actorLine('Collected', p)}<p class="muted">${splitText(p.splits)}</p>
 ${p.note ? `<p>${esc(p.note)}</p>` : ''}
 ${p.corrections.map((r) => `<div class="audit">${date(r.date)} · Corrected ${money(r.previousPaise)} (${esc(r.previousMethod)}) to ${money(r.amountPaise)} (${esc(r.method)})${reasonLine(r)}${actorLine('Corrected', r)}</div>`).join('')}
 ${p.refunds.map((r) => `<div class="audit">${date(r.date)} · Refunded ${money(r.amountPaise)} by ${esc(r.method)}<br>${splitText(r.splits)}${reasonLine(r)}${actorLine('Refunded', r)}</div>`).join('')}
 <div class="history-row"><b>Net ${money(remaining(p))}</b><div class="actions">
 ${button('Correct', 'correct', { id: p.id, small: true })}
 ${remaining(p) > 0 ? button('Refund', 'refund', { id: p.id, small: true, extra: 'danger' }) : ''}</div></div></article>`;
}
function studentDetail(s, tab = 'Periods', page = 1) {
  if (!can('fees'))
    return openModal(
      s.name,
      `<div class="dialog-body">${summaryLine(s, 'Phone', s.phone || '—')}<p>Guardian · ${esc(s.guardian || '—')}</p><p>Joined ${date(s.joiningDate)} · Roll ${esc(s.rollNumber)}</p></div>`,
      `<div class="dialog-actions">${!s.archivedAt ? button('Archive', 'archive-student', { id: s._id }) + button('Transfer', 'transfer', { id: s._id }) : ''}${button('Edit details', 'edit-student', { id: s._id })}${button('Close', 'close')}</div>`,
    );
  state.history = tab;
  const due = sumBy(
    s.cycles.filter((c) => c.status === 'Due'),
    balance,
  );
  const changes = [
    ...s.transfers.map((t) => ({
      date: t.date,
      desc:
        'Transferred from ' +
        t.from +
        (t.fromRollNumber ? ' (roll ' + t.fromRollNumber + ')' : '') +
        ' to ' +
        t.to,
    })),
    ...s.waivers.map((w) => ({
      date: w.date,
      desc:
        'Waived ' +
        money(w.amountPaise) +
        ' for ' +
        date(w.start) +
        (w.reason ? ' · ' + w.reason : '') +
        (isAdmin()
          ? w.actor
            ? ' · Waived by ' + actorName(w.actor)
            : ' · Staff member not recorded'
          : ''),
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const [list, renderRow] =
    tab === 'Periods'
      ? [[...s.cycles].reverse(), periodCard]
      : tab === 'Payments'
        ? [[...s.payments].reverse(), paymentCard]
        : [
            changes,
            (x) =>
              `<div class="history-entry"><strong>${date(x.date)}</strong><p>${esc(x.desc)}</p></div>`,
          ];
  const items =
    list
      .slice((page - 1) * 12, page * 12)
      .map(renderRow)
      .join('') || empty('No entries yet', 'New entries will appear here.');
  const meta = [
    ['Roll number', s.rollNumber],
    ['Student ID', s.studentCode],
    ['Batch', s.batch],
    ['Joining date', date(s.joiningDate)],
    [s.customFeePaise != null ? 'Custom monthly fee' : 'Monthly fee', money(s.monthlyFeePaise)],
    ['Phone', s.phone],
    ['Guardian', s.guardian],
  ];
  openModal(
    s.name,
    `<div class="dialog-body">
 <div class="details-meta">${meta.map(([k, v]) => `<div><span>${k}</span><strong>${esc(v || '—')}</strong></div>`).join('')}</div>
 <div class="summary-line"><div><small>Total due</small><strong>${money(due)}</strong></div>
 ${!s.archivedAt || due ? button('Collect fee', 'pay', { id: s._id, primary: true }) : ''}</div>
 ${s.archivedAt ? `<p>Archived on ${date(s.archivedAt)}</p>` : ''}
 ${tabs(['Periods', 'Payments', 'Changes'], tab, 'history-tab')}
 ${items}
 <div class="pager">${page > 1 ? button('Previous', 'history-page', { id: String(page - 1), small: true }) : ''}
 ${page * 12 < list.length ? button('Next', 'history-page', { id: String(page + 1), small: true }) : ''}</div></div>`,
    `<div class="dialog-actions">${!s.archivedAt ? button('Archive', 'archive-student', { id: s._id, extra: 'danger' }) + button('Transfer', 'transfer', { id: s._id }) : ''}
 ${button('Edit details', 'edit-student', { id: s._id })}${button('Close', 'close')}</div>`,
  );
}
function methodField(value = 'Cash') {
  return `<div class="field"><label for="f-method">Payment method</label><select id="f-method" name="method">${[
    'Cash',
    'UPI',
    'Bank transfer',
    'Card',
    'Other',
  ]
    .map((m) => `<option ${m === value ? 'selected' : ''}>${m}</option>`)
    .join('')}</select></div>`;
}
function adjustmentForm(kind, id) {
  const s = state.detail,
    waiver = kind === 'waive',
    correction = kind === 'correct';
  const item = waiver ? s.cycles.find((c) => c.start === id) : s.payments.find((p) => p.id === id);
  const value = waiver ? balance(item) : correction ? item.amountPaise : remaining(item);
  const title = waiver ? 'Waive fee' : correction ? 'Correct payment' : 'Refund payment';
  const help = waiver
    ? 'Reduce the remaining fee for this period.'
    : correction
      ? 'Enter the corrected total before refunds. Zero cancels an unrefunded payment. Changes apply to the original collection date.'
      : 'Record a refund already given. The latest months are reversed first and their balances reopen.';
  modalForm(
    title,
    kind,
    id,
    `<div class="full">${summaryLine(s, waiver ? 'Amount due' : 'Payment total', money(waiver ? value : item.amountPaise))}
 <p>${waiver ? period(item) : splitText(item.splits)}</p><p class="muted">${help}</p></div>` +
      field(
        'amount',
        correction ? 'Corrected total (₹)' : waiver ? 'Waiver amount (₹)' : 'Refund amount (₹)',
        value / 100,
        moneyInput() + ' required',
        '',
        waiver,
      ) +
      (waiver ? '' : methodField(item.method)) +
      field('reason', 'Reason (optional)', '', 'maxlength="200"', '', true),
    title,
  );
}
function payForm(s, start, selected, months = 12) {
  const rows = payablePeriods(s);
  const due = rows.filter((c) => c.start <= s.today);
  const advances = rows.filter((c) => c.start > s.today);
  const automatic = !start && !selected;
  months = Math.max(months, advances.findIndex((c) => c.start === start) + 1);
  const future = advances.slice(0, months);
  const marks = new Set(selected || [start || due[0]?.start]);
  const group = (list) =>
    list
      .map(
        (c) => `<label class="period-choice">
 <input type="checkbox" name="starts" value="${c.start}" data-balance="${balance(c)}" ${marks.has(c.start) ? 'checked' : ''}>
 <span>${period(c)}<small>${esc(c.batch)}${c.paidPaise ? ' · Part paid' : ''}</small></span>
 <b>${money(balance(c))}</b></label>`,
      )
      .join('');
  const show = future.some((c) => marks.has(c.start)) || !due.length;
  modalForm(
    'Collect fee',
    'payments',
    s._id,
    `<div class="full">
 ${summaryLine(s, 'Total due', '₹0')}
 <div class="payment-mode" role="group" aria-label="How to apply this payment">
   <label><input type="radio" name="mode" value="automatic" ${automatic ? 'checked' : ''}>Enter amount</label>
   <label><input type="radio" name="mode" value="manual" ${automatic ? '' : 'checked'}>Select months</label>
 </div>
 <p id="amount-help" class="muted">Oldest unpaid fees are covered first. ${s.archivedAt ? 'Only existing dues can be paid.' : 'Any extra pays future months in advance.'}</p>
 <fieldset id="period-picker">
 ${
   due.length
     ? `<div class="history-row"><h3>Fees due</h3><label class="tick"><input type="checkbox" id="all-due">Select all dues</label></div>
 <div class="period-list" id="dues">${group(due)}</div>`
     : ''
 }
 ${
   !s.archivedAt
     ? `<details class="advance" ${show ? 'open' : ''}><summary>Advance payments</summary>
 <div class="period-list">${group(future) || '<p>All these periods are settled.</p>'}</div>
 ${months < advances.length ? button('Show more months', 'more-months', { id: String(months + 12), small: true }) : ''}</details>`
     : ''
 }
 </fieldset>
 </div>` +
      field(
        'amount',
        'Amount received (₹)',
        '',
        moneyInput() + ' required placeholder="Enter amount"',
        '',
      ) +
      methodField() +
      field('note', 'Note / reference (optional)', '', 'maxlength="200"', '', true) +
      '<div id="allocation" class="full" aria-live="polite"></div>',
    'Collect payment',
  );
  updateSelection(true);
  if (automatic && matchMedia('(pointer:fine)').matches) $('#f-amount').focus({ preventScroll: true });
  if (start) {
    const checked = $('#modal-form input[name="starts"]:checked');
    if (checked) {
      const container = checked.closest('.period-list');
      container.scrollTop = checked.closest('.period-choice').offsetTop - container.offsetTop;
    }
  }
}
function payablePeriods(s) {
  return [...s.cycles, ...s.future]
    .filter((c) => balance(c) > 0)
    .sort((a, b) => a.start.localeCompare(b.start));
}
function selectedPeriods() {
  return Array.from(body.querySelectorAll('input[name="starts"]:checked'));
}
function updateSelection(resetAmount) {
  const s = state.detail;
  const automatic = $('#modal-form input[name="mode"]:checked').value === 'automatic';
  const picker = $('#period-picker');
  picker.hidden = picker.disabled = automatic;
  $('#amount-help').hidden = !automatic;
  const dues = Array.from(body.querySelectorAll('#dues input'));
  const dueCount = dues.filter((x) => x.checked).length;
  if ($('#all-due')) {
    $('#all-due').checked = dueCount === dues.length;
    $('#all-due').indeterminate = dueCount > 0 && dueCount < dues.length;
  }
  const chosen = automatic
    ? payablePeriods(s)
    : selectedPeriods().map((x) => ({ start: x.value, balancePaise: Number(x.dataset.balance) }));
  const total = sumBy(chosen, balance);
  const totalDue = sumBy(
    chosen.filter((c) => c.start <= s.today),
    balance,
  );
  const field = $('#f-amount');
  const summary = $('#modal-form .summary-line > div:last-child');
  summary.querySelector('small').textContent = automatic ? 'Total due' : 'Total selected';
  summary.querySelector('strong').textContent = money(automatic ? totalDue : total);
  if (resetAmount && !field.dataset.manual) field.value = !automatic && total ? total / 100 : '';
  let left = Math.round(Number(field.value) * 100) || 0;
  $('#modal-form button[type="submit"]').disabled =
    !total || left <= 0 || left > total || !field.validity.valid;
  const area = $('#allocation');
  if (!total) {
    area.innerHTML =
      '<small>' +
      (automatic
        ? 'No payable fees or advance periods available.'
        : 'Select one or more months to continue.') +
      '</small>';
    return;
  }
  if (left > total) {
    area.innerHTML = `<div class="error-box">The most you can apply ${automatic ? 'to these fees' : 'to these months'} is ${money(total)}.</div>`;
    return;
  }
  if (left <= 0 || !field.validity.valid) {
    area.innerHTML =
      field.value && !field.validity.valid
        ? '<div class="error-box">Use digits and up to two decimal places.</div>'
        : '';
    return;
  }
  const breakdown = [];
  for (const c of chosen) {
    if (!left) break;
    const paid = Math.min(left, balance(c));
    left -= paid;
    breakdown.push(
      `<div class="rate-summary"><span>${date(c.start)}${c.start > s.today ? ' · Advance' : ''}${paid < balance(c) ? ' · Partial' : ''}</span><strong>${money(paid)}</strong></div>`,
    );
  }
  area.innerHTML = `<div class="allocation"><b>Payment breakdown</b>${breakdown.join('')}</div>`;
}

function reportsPage() {
  const day = state.data.today;
  const range = state.range;
  const fields =
    range === 'day'
      ? field('day', 'Day', state.reportDay || day, 'type="date" required min="1900-01-01"')
      : range === 'month'
        ? field(
            'month',
            'Month',
            state.reportMonth || day.slice(0, 7),
            'type="month" min="1900-01" required',
          )
        : range === 'year'
          ? field(
              'year',
              'Year',
              state.reportYear || day.slice(0, 4),
              'type="text" inputmode="numeric" pattern="19[0-9]{2}|[2-9][0-9]{3}" maxlength="4" required',
            )
          : field(
              'from',
              'From',
              state.from || day.slice(0, 8) + '01',
              'type="date" required min="1900-01-01"',
            ) + field('to', 'To', state.to || day, 'type="date" required min="1900-01-01"');
  return (
    headline('Reports', 'Review collections, refunds and adjustments in Indian calendar dates.') +
    `<section class="panel report-filters"><div class="toolbar">
 ${tabs(['Daily', 'Monthly', 'Yearly', 'Custom'], { day: 'Daily', month: 'Monthly', year: 'Yearly', custom: 'Custom' }[range], 'range')}
 <form id="range-form">${fields}<button type="submit" class="button primary">View report</button></form>
 </div></section><div id="report-content" aria-live="polite"></div>`
  );
}
function reportTable(title, heading, rows) {
  return `<section class="panel report-table"><div class="panel-head"><h2>${title}</h2></div>
 ${
   rows.length
     ? `<div class="table-scroll"><table><thead><tr><th>${heading}</th><th>Collected</th><th>Refunded</th><th>Net</th></tr></thead>
 <tbody>${rows
   .map(
     (
       row,
     ) => `<tr><td>${heading === 'Date' ? date(row.name) : esc(row.name)}</td><td>${money(row.collected)}</td>
 <td>${money(row.refunded)}</td><td class="money">${money(row.collected - row.refunded)}</td></tr>`,
   )
   .join('')}</tbody></table></div>`
     : '<p class="panel-foot">No payments or refunds in this range.</p>'
 }</section>`;
}
const activityNames = {
  collect: 'Collected',
  waive: 'Waived',
  refund: 'Refunded',
  correct: 'Corrected',
};
const eventClock = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});
function activityPanel() {
  return `<section id="activity" class="panel">
   <div class="panel-head"><div><h2>Staff activity</h2><p class="muted">Original entries in this date range. Corrections appear separately.</p></div></div>
   <div class="toolbar"><label class="field">Recorded by<select id="staff-filter"><option value="">All staff</option></select></label>
   <label class="field">Action<select id="activity-filter"><option value="">All actions</option>${Object.entries(
     activityNames,
   )
     .map(([k, v]) => `<option value="${k}">${v}</option>`)
     .join('')}</select></label></div>
   <div id="activity-results" aria-live="polite"></div></section>`;
}
function activityEntry(r) {
  const when = date(r.date) + (r.at ? ' · ' + eventClock.format(new Date(r.at)) : '');
  const previous =
    r.action === 'correct' ? money(r.previousPaise) + ' (' + esc(r.previousMethod) + ') → ' : '';
  const periods = r.start ? date(r.start) : splitText(r.splits || []);
  return `<article class="activity-entry">
    <div><span class="event-type ${r.action}">${activityNames[r.action]}</span><small>${when} IST</small></div>
    <div><b>${esc(r.student)}</b><small>${esc(r.code)}</small><p class="actor-line">${r.actor ? 'Recorded by ' + esc(actorName(r.actor)) : 'Staff member not recorded'}</p></div>
    <div><strong>${previous}${money(r.amountPaise)}${r.method ? ' (' + esc(r.method) + ')' : ''}</strong>
    ${periods ? `<small>Period starts · ${periods}</small>` : ''}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div>
    ${button('View student', 'student-detail', { id: r.studentId, small: true })}
  </article>`;
}
async function loadActivity(page = 1) {
  const area = $('#activity-results'),
    staff = $('#staff-filter');
  if (!area || !isAdmin()) return;
  const { from, to } = area.dataset;
  const filters = { from, to, page, staff: staff.value, kind: $('#activity-filter').value };
  const request = new URLSearchParams(filters).toString();
  area.dataset.request = request;
  area.textContent = 'Loading activity…';
  try {
    const data = await api('/reports/activity?' + request);
    if (area.dataset.request !== request || !area.isConnected) return;
    staff.length = 1;
    for (const item of data.people) staff.add(new Option(actorName(item.actor), item.id));
    staff.value = filters.staff;
    area.innerHTML =
      (data.rows.map(activityEntry).join('') || '<p class="panel-foot">No matching fee activity.</p>') +
      `<div class="panel-foot">${countText(data.count, 'event')}${pager(data.count, data.page, data.pageSize, 'activity-page')}</div>`;
  } catch (e) {
    if (area.dataset.request === request) area.textContent = e.message;
  }
}
async function loadReport() {
  const form = $('#range-form');
  if (!form.reportValidity()) return;
  const { day, month, year, from, to } = Object.fromEntries(new FormData(form));
  let start = from,
    end = to;
  if (day) {
    state.reportDay = day;
    start = end = day;
  }
  if (month) {
    state.reportMonth = month;
    start = month + '-01';
    const [y, m] = month.split('-').map(Number);
    end = month + '-' + new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  if (year) {
    state.reportYear = year;
    start = year + '-01-01';
    end = year + '-12-31';
  }
  if (from) {
    state.from = from;
    state.to = to;
  }
  const token = ++pendingView;
  const area = $('#report-content');
  area.textContent = 'Loading report…';
  try {
    const r = await api('/reports?' + new URLSearchParams({ from: start, to: end }));
    if (token !== pendingView) return;
    area.innerHTML = `<h2 class="report-title">${date(start)}${start !== end ? ' – ' + date(end) : ''}</h2>
  <div class="metrics">
  ${metric('Collected', money(r.collected), 'Before refunds', 'wallet')}
  ${metric('Refunds', money(r.refunded), 'Returned in this range', 'clock', true)}
  ${metric('Net collection', money(r.net), 'Collected less refunds', 'check')}
  ${metric('Discounts & waivers', money(r.discount + r.waived), money(r.discount) + ' discounts · ' + money(r.waived) + ' waived', 'students')}
  </div>
  <section class="panel current-balances"><strong>As of ${date(state.data.today)}</strong><span>Total due <b>${money(r.due)}</b></span></section>
  <p class="muted">Collections include advances on the day paid. Corrections update the original payment. Discounts follow the period start date and waivers follow the adjustment date. Batch names reflect the billed period.</p>
  ${isAdmin() ? activityPanel() : ''}
  ${reportTable('By payment method', 'Method', r.methods)}
  ${reportTable('By batch', 'Batch', r.batches)}
  ${reportTable('Daily activity', 'Date', r.dates)}`;
    if (isAdmin()) {
      Object.assign($('#activity-results').dataset, { from: start, to: end });
      await loadActivity();
    }
  } catch (e) {
    if (token === pendingView) area.innerHTML = empty('Could not load report', e.message);
  }
}
function confirmAction(title, message, action, id) {
  openModal(
    title,
    '<div class="dialog-body"><p>' +
      esc(message) +
      '</p><div id="form-error" class="error-box" hidden></div></div>',
    '<div class="dialog-actions">' +
      button('Cancel', 'close') +
      button('Confirm', action, { id, extra: 'danger' }) +
      '</div>',
  );
}

function listResults() {
  const students = state.page === 'students';
  const list = students ? studentRows() : teacherRows();
  $('#' + (students ? 'student' : 'teacher') + '-results').innerHTML = (
    students ? studentTable : teacherTable
  )(portion(list));
  $('#result-count').innerHTML =
    countText(list.length, students ? 'student' : 'teacher') + pager(list.length);
}
function inlineError(error) {
  const area = modal.open ? body.querySelector('#form-error') : $('#auth-error');
  if (area) {
    area.hidden = false;
    area.textContent = error.message;
    area.scrollIntoView({ block: 'nearest' });
  } else if (modal.open) {
    const box = document.createElement('div');
    box.className = 'error-box';
    box.textContent = error.message;
    body.querySelector('.dialog-head').after(box);
  } else notify(error.message, true);
}
document.addEventListener('input', (e) => {
  const { id, value } = e.target;
  const scope = e.target.dataset.rollFilter;
  if (scope) {
    state.roster[scope].rollNumber = value.trim();
    refreshRoster(scope);
    return;
  }
  if (id === 'choose-search') {
    studentChoices(value);
    return;
  }
  if (id === 'f-customFee') {
    ratePreview();
    return;
  }
  if (id === 'f-amount' && $('#allocation')) {
    e.target.dataset.manual = 'yes';
    updateSelection(false);
    return;
  }
  if (id === 'fee-search') {
    state.pageNo = 1;
    state.search = value;
    ++pendingView;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadFees, 150);
    return;
  }
  if (id === 'student-search') state.studentSearch = value;
  else if (id === 'teacher-search') state.teacherSearch = value;
  else return;
  state.pageNo = 1;
  listResults();
});
document.addEventListener('change', (e) => {
  if (['staff-filter', 'activity-filter'].includes(e.target.id)) {
    loadActivity();
    return;
  }
  const scope = e.target.dataset.batchFilter;
  if (scope) {
    state.roster[scope] = { batchId: e.target.value };
    if (scope !== 'overview') $('#' + scope + '-roll').value = '';
    refreshRoster(scope);
    return;
  }
  if (['custom-toggle', 'f-batchId'].includes(e.target.id)) ratePreview();
  if (e.target.name === 'mode') {
    updateSelection(true);
    return;
  }
  if (e.target.id === 'all-due') {
    body.querySelectorAll('#dues input').forEach((x) => (x.checked = e.target.checked));
    updateSelection(true);
  }
  if (e.target.name === 'starts') updateSelection(true);
});
async function saved(message) {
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
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (!saving) closeModal();
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || saving) return;
  ++detailToken;
  const { action, id } = el.dataset;
  try {
    switch (action) {
      case 'reset-settings':
      case 'remove-logo': {
        const form = $('#settings-form');
        if (action === 'reset-settings')
          for (const key of Object.keys(defaults)) form.elements[key].value = '';
        logoChanges.set(form, { preview: '', payload: { logo: '' } });
        $('#site-logo').value = '';
        previewSettings(form);
        break;
      }
      case 'reload':
        location.reload();
        break;
      case 'refresh':
        saving = true;
        await reloadView();
        break;
      case 'batch-students':
      case 'batch-fees': {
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
        break;
      }
      case 'mobile-menu':
        openModal(
          'More',
          '<div class="dialog-body mobile-menu">' +
            accountLabel(branding) +
            '<nav class="nav">' +
            navLinks(true) +
            '</nav>' +
            signOut() +
            '</div>',
        );
        break;
      case 'view-dues':
      case 'navigate':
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
        break;
      case 'activity-page':
        $('#activity').scrollIntoView({ block: 'start' });
        await loadActivity(Number(id));
        break;
      case 'page':
        state.pageNo = Number(id);
        if (state.page === 'dashboard') {
          await loadFees();
          $('.due-heading')?.scrollIntoView({ block: 'nearest' });
          break;
        }
        render();
        window.scrollTo(0, 0);
        break;
      case 'logout':
        await api('/logout', 'POST', {});
        closeModal();
        showAuth(false);
        break;
      case 'close':
        closeModal();
        break;
      case 'add-student':
        studentForm();
        break;
      case 'edit-student':
        studentForm(id);
        break;
      case 'more-choices':
        studentChoices($('#choose-search').value, Number(id));
        break;
      case 'choose-student':
        chooseStudent();
        break;
      case 'add-teacher':
        teacherForm();
        break;
      case 'edit-teacher':
        teacherForm(id);
        break;
      case 'add-batch':
        batchForm();
        break;
      case 'edit-batch':
        batchForm(id);
        break;
      case 'student-detail':
      case 'payment-history':
        studentDetail(await loadDetail(id), action === 'student-detail' ? 'Periods' : 'Payments');
        break;
      case 'history-tab':
        studentDetail(state.detail, id);
        break;
      case 'history-page':
        studentDetail(state.detail, state.history, Number(id));
        break;
      case 'transfer':
        transferForm(state.detail);
        break;
      case 'pay': {
        const [studentId, start] = id.split('|');
        payForm(await loadDetail(studentId, 120), start);
        break;
      }
      case 'more-months': {
        const data = new FormData($('#modal-form'));
        const manual = $('#f-amount').dataset.manual;
        const key = $('#modal-form').dataset.key;
        payForm(state.detail, null, data.getAll('starts'), Number(id));
        if (key) $('#modal-form').dataset.key = key;
        for (const key of ['method', 'note', 'amount']) $('#f-' + key).value = data.get(key);
        if (manual) $('#f-amount').dataset.manual = 'yes';
        updateSelection(false);
        $('.advance').open = true;
        $('.advance').scrollIntoView({ block: 'nearest' });
        break;
      }
      case 'waive':
      case 'correct':
      case 'refund':
        adjustmentForm(action, id);
        break;
      case 'toggle-months': {
        const months = document.getElementById(el.getAttribute('aria-controls'));
        months.hidden = !months.hidden;
        el.setAttribute('aria-expanded', String(!months.hidden));
        break;
      }
      case 'fee-filter':
        state.filter = id;
        state.pageNo = 1;
        render();
        break;
      case 'student-filter':
        state.studentFilter = id;
        state.pageNo = 1;
        render();
        break;
      case 'range':
        state.range = { Daily: 'day', Monthly: 'month', Yearly: 'year', Custom: 'custom' }[id];
        render();
        break;
      case 'delete-batch':
        confirmAction(
          'Delete batch?',
          'Only batches with no current or former students can be removed.',
          'confirm-delete-batch',
          id,
        );
        break;
      case 'archive-student':
        confirmAction(
          'Archive student?',
          'This stops new bills. Existing dues remain payable. Any advances stay in payment history and can be refunded.',
          'confirm-archive',
          id,
        );
        break;
      case 'remove-teacher':
        confirmAction(
          'Remove teacher?',
          'This removes the teacher’s login and contact details. Their recorded fee activity will stay in Reports.',
          'confirm-remove',
          id,
        );
        break;
      case 'confirm-delete-batch':
      case 'confirm-remove':
      case 'confirm-archive': {
        saving = true;
        el.disabled = true;
        if (action === 'confirm-archive') {
          el.dataset.key ||= crypto.randomUUID();
          await api('/students/' + id + '/archive', 'POST', {
            rev: state.detail.rev,
            submissionId: el.dataset.key,
          });
          await saved('Student archived.');
        } else {
          const batch = action === 'confirm-delete-batch';
          await api((batch ? '/batches/' : '/teachers/') + id, 'DELETE', {});
          await saved(batch ? 'Batch deleted.' : 'Teacher removed.');
        }
        break;
      }
    }
  } catch (err) {
    if (!err.cancelled) inlineError(err);
  } finally {
    saving = false;
    el.disabled = false;
  }
});

function requestFor(form) {
  const raw = new FormData(form),
    data = Object.fromEntries(raw);
  const { type, id } = form.dataset;
  if (type === 'teacher' && isAdmin()) {
    data.permissions = raw.getAll('permissions');
    data.enabled = raw.has('enabled');
  }
  if (type === 'batch' || type === 'teacher')
    return [
      (type === 'batch' ? '/batches' : '/teachers') + (id ? '/' + id : ''),
      id ? 'PATCH' : 'POST',
      data,
      (type === 'batch' ? 'Batch' : 'Teacher') + (id ? ' updated.' : ' added.'),
    ];
  form.dataset.key ||= crypto.randomUUID();
  data.submissionId = form.dataset.key;
  if (data.batchId) data.batchFeePaise = byId(state.data.batches, data.batchId)?.monthlyFeePaise;
  if (type === 'student') {
    if ($('#custom-toggle') && !$('#custom-toggle').checked) data.customFee = null;
    if (id) data.rev = student(id).rev;
    return [
      '/students' + (id ? '/' + id : ''),
      id ? 'PATCH' : 'POST',
      data,
      id ? 'Student updated.' : 'Student added.',
    ];
  }
  const s = state.detail;
  data.rev = s.rev;
  if (type === 'transfer') data.keepCustom = data.rate === 'keep';
  if (type === 'payments') {
    if (data.mode === 'automatic') data.ratePaise = s.monthlyFeePaise;
    else {
      data.starts = raw.getAll('starts');
      data.totalPaise = sumBy(selectedPeriods(), (x) => Number(x.dataset.balance));
    }
  }
  if (type === 'refund' || type === 'correct') data.paymentId = id;
  if (type === 'waive') data.start = id;
  const message = {
    transfer: 'Student transferred.',
    payments: 'Payment of ' + money(Math.round(Number(data.amount) * 100)) + ' recorded.',
    waive: 'Fee waived.',
    refund: 'Refund recorded.',
    correct: 'Payment corrected.',
  }[type];
  return ['/students/' + s._id + '/' + type, 'POST', data, message];
}
document.addEventListener('submit', async (e) => {
  const form = e.target;
  e.preventDefault();
  if (form.id === 'range-form') {
    await loadReport();
    return;
  }
  if (saving || !['auth-form', 'modal-form', 'settings-form', 'password-form'].includes(form.id)) return;
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  saving = true;
  submit.disabled = true;
  const error = form.querySelector('#form-error,#auth-error,#password-error');
  error.hidden = true;
  try {
    if (form.id === 'password-form') {
      await api('/password', 'POST', Object.fromEntries(new FormData(form)));
      form.reset();
      notify('Password changed. Other sessions signed out.');
      return;
    }
    if (form.id === 'settings-form') {
      if (!state.data.settings || state.data.logoCanvasSize !== logoSize) {
        error.textContent =
          'Restart FeeDesk with npm start and reload this page to enable saving settings.';
        error.hidden = false;
        return;
      }
      const result = await api('/settings', 'PUT', {
        ...readSettings(form),
        ...logoChanges.get(form)?.payload,
      });
      state.data.settings = result.settings;
      setBranding(result.settings);
      render();
      notify('Settings saved.');
      return;
    }
    if (form.id === 'auth-form') {
      await api(
        form.dataset.setup === 'true' ? '/setup' : '/login',
        'POST',
        Object.fromEntries(new FormData(form)),
      );
      state.page = 'dashboard';
      await saved('Signed in.');
      return;
    }
    const [path, method, data, message] = requestFor(form);
    const result = await api(path, method, data);
    await saved(result.rollNumber ? message + ' Roll ' + result.rollNumber : message);
  } catch (e) {
    if (form.id === 'password-form') {
      error.textContent = e.message;
      error.hidden = false;
      return;
    }
    if (!e.status && form.id !== 'auth-form')
      inlineError(
        Error(
          'Could not confirm the save. Retry the same details or refresh and check history before entering it again.',
        ),
      );
    else inlineError(e);
  } finally {
    submit.disabled = false;
    saving = false;
  }
});
function checkDay() {
  if (!state.data || saving || document.hidden) return;
  const session = refreshToken;
  api('/auth')
    .then((auth) => {
      if (
        session === refreshToken &&
        auth.authenticated &&
        state.data &&
        !saving &&
        JSON.stringify(auth.user) !== JSON.stringify(state.data.user)
      ) {
        closeModal();
        return reloadView();
      }
      if (session === refreshToken && !auth.authenticated && !saving) {
        closeModal();
        showAuth(auth.setupRequired);
        notify('Session ended. Please sign in.', true);
      }
    })
    .catch(() => {});
  if (modal.open) return;
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
  if (day !== state.data.today) reloadView().catch((e) => notify(e.message, true));
}
setInterval(checkDay, 60000);
document.addEventListener('visibilitychange', checkDay);
start();
