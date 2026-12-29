import { date, esc, initials, money } from '../core/format.js';
import { can } from '../core/permissions.js';
import { button } from '../ui/components.js';

export function identity(s) {
  return `<div class="profile-identity">
    <div class="profile-avatar" aria-hidden="true">${initials(s.name)}</div>
    <div><div class="profile-code">${esc(s.studentCode || s.username)}
      <span class="status ${s.archivedAt ? '' : 'active'}">${s.archivedAt ? 'Archived' : 'Active'}</span></div>
    <h1>${esc(s.name)}</h1>
    <p>${s.batchClass ? 'Class ' + esc(s.batchClass) + ' · ' : ''}${esc(s.batch)} · Roll ${esc(s.rollNumber)}</p></div>
  </div>`;
}

export function profileHeader(s) {
 const more = !s.archivedAt && (
  can('manageStudentLogin') ||
  can('archive') ||
  can('transfer')
);
  return `<section class="panel profile-head">
    ${identity(s)}
    <div class="profile-tools">
      ${!s.archivedAt || s.due ? button('Collect fee', 'pay', { id: s._id, primary: true, icon: 'wallet' }) : ''}
      ${button('Edit details', 'edit-student', { id: s._id })}
      ${more ? button('More', 'profile-more') : ''}
    </div>
  </section>`;
}

export function profileMetrics(s) {
  if (!can('fees')) return '';
  const metrics = [
    ['Total paid', s.paid, 'After refunds'],
    ['Total due', s.due, 'Unpaid to date'],
    ['Monthly fee', s.monthlyFeePaise, s.customFeePaise != null ? 'Custom rate' : 'Batch rate'],
    ['Waived', s.waived, 'All periods'],
  ];
  return (
    '<div class="profile-metrics">' +
    metrics
      .map(
        ([label, amount, note]) =>
          `<div class="panel"><span>${label}</span><strong class="${label === 'Total due' && amount ? 'balance' : ''}">${money(amount)}</strong><small>${note}</small></div>`,
      )
      .join('') +
    '</div>'
  );
}

export function infoPanel(title, fields) {
  return `<section class="panel profile-info"><h2>${esc(title)}</h2><dl>
    ${fields.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value ?? '') || '—'}</dd></div>`).join('')}
  </dl></section>`;
}

export function overview(s) {
  return (
    '<div class="profile-columns">' +
    infoPanel('Personal information', [
      ['Full name', s.name],
      ['Student ID', s.studentCode],
      ['Parent or guardian', s.guardian],
      ['Phone', s.phone],
    ]) +
    infoPanel('Enrolment', [
      ['Batch', s.batch],
      ['Class', s.batchClass],
      ['Roll number', s.rollNumber],
      ['Joined', date(s.joiningDate)],
      ...(s.archivedAt ? [['Archived', date(s.archivedAt)]] : []),
      ...(can('fees') || can('edit')
        ? [
            ['Batch fee', money(s.batchFeePaise)],
            ['Monthly concession', money(Math.max(0, s.batchFeePaise - s.monthlyFeePaise))],
          ]
        : []),
    ]) +
    '</div>'
  );
}
