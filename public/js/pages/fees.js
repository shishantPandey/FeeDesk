import { api } from '../core/api.js';
import { $ } from '../core/dom.js';
import { countText, esc, money } from '../core/format.js';
import { can } from '../core/permissions.js';
import { state, student } from '../core/state.js';
import { periodCard } from '../fees/display.js';
import { button, empty, headline, pager, person, tabs } from '../ui/components.js';
import { icon } from '../ui/icons.js';
import { rosterFilters } from '../ui/roster-filters.js';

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
          : button('History', 'payment-history', { id: studentId, small: true });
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

export function fees() {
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
export async function loadFees() {
  const token = ++state.pendingView;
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
    if (token !== state.pendingView) return;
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
    if (token === state.pendingView)
      $('#fee-results').innerHTML = empty('Could not load fees', e.message, button('Retry', 'refresh'));
  }
}

export function toggleMonths(el) {
  const months = document.getElementById(el.getAttribute('aria-controls'));
  months.hidden = !months.hidden;
  el.setAttribute('aria-expanded', String(!months.hidden));
}
