import { examAccess, bindExamAccess } from '../question-bank/access.js';
import { countText, esc } from '../core/format.js';
import { isAdmin } from '../core/permissions.js';
import { byId, state } from '../core/state.js';
import { button, empty, headline, pager, person, portion, searchbox } from '../ui/components.js';
import { modalForm } from '../ui/dialogs.js';
import { field } from '../ui/fields.js';

export function teacherRows() {
  let q = state.teacherSearch.toLowerCase();
  return state.data.teachers.filter((t) =>
    (t.name + ' ' + (t.username || '') + ' ' + t.subject + ' ' + t.phone + ' ' + t.email)
      .toLowerCase()
      .includes(q),
  );
}

export function teacherTable(list) {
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

export function teachersPage() {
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

export function teacherForm(id) {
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
          state.passwordPolicy.teacher +
          '" maxlength="128" autocomplete="new-password" ' +
          (t?.username ? '' : 'required'),
        t?.username
          ? 'Leave blank to keep the current password.'
          : 'At least ' + state.passwordPolicy.teacher + ' characters.',
      ) +
      (isAdmin()
        ? `<div class="full access-options"><label><input type="checkbox" name="enabled" ${t?.enabled === false ? '' : 'checked'}> Allow sign-in</label>
      <h3>Teacher permissions</h3><small>Fee actions include student and payment history. Totals include reports and fee history. Student changes include viewing students.</small>
      <div>${Object.entries(state.data.permissions)
        .filter(([key]) => !Object.hasOwn(state.data.examPermissions, key))
        .map(
          ([key, label]) =>
            `<label><input type="checkbox" name="permissions" value="${key}" ${t?.permissions?.includes(key) ? 'checked' : ''}> ${esc(label)}</label>`,
        )
        .join('')}</div></div>` + examAccess(t)
        : '') +
      field('subject', 'Subject (optional)', t?.subject || '', 'maxlength="80"') +
      field('phone', 'Phone number (optional)', t?.phone || '', 'type="tel" maxlength="30"') +
      field('email', 'Email (optional)', t?.email || '', 'type="email" maxlength="100"', '', true),
    t ? 'Save changes' : 'Add teacher',
    t ? button('Remove', 'remove-teacher', { id, extra: 'danger' }) : '',
  );
  if (isAdmin()) bindExamAccess();
}
