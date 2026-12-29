import { api } from '../core/api.js';
import { $ } from '../core/dom.js';
import { date, esc, money } from '../core/format.js';
import { isAdmin } from '../core/permissions.js';
import { state } from '../core/state.js';
import { empty, headline, metric, tabs } from '../ui/components.js';
import { field } from '../ui/fields.js';
import { activityPanel, loadActivity } from './staff-activity.js';

export function reportsPage() {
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

export async function loadReport() {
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
  const token = ++state.pendingView;
  const area = $('#report-content');
  area.textContent = 'Loading report…';
  try {
    const r = await api('/reports?' + new URLSearchParams({ from: start, to: end }));
    if (token !== state.pendingView) return;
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
    if (token === state.pendingView) area.innerHTML = empty('Could not load report', e.message);
  }
}
