import { api } from '../core/api.js';
import { $ } from '../core/dom.js';
import { countText, date, esc, money } from '../core/format.js';
import { isAdmin } from '../core/permissions.js';
import { actorName, splitText } from '../fees/display.js';
import { button, pager } from '../ui/components.js';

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

export function activityPanel() {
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

export async function loadActivity(page = 1) {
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
