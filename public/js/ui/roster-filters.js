import { esc } from '../core/format.js';
import { state } from '../core/state.js';
import { searchbox } from './components.js';

export function batchFilter(scope) {
  const { batchId = '' } = state.roster[scope];
  return `<label>Batch<select id="${scope}-batch" data-batch-filter="${scope}">
 <option value="">All batches</option>
 ${state.data.batches.map((b) => `<option value="${esc(b._id)}" ${b._id === batchId ? 'selected' : ''}>${esc(b.name)}${b.batchClass ? ' · Class ' + esc(b.batchClass) : ''}</option>`).join('')}
 </select></label>`;
}

export function rosterFilters(scope, search) {
  const { rollNumber = '' } = state.roster[scope];
  return `<div class="roster-filters">
 ${batchFilter(scope)}
 <label>Roll no.<input id="${scope}-roll" data-roll-filter="${scope}" type="search" inputmode="numeric" placeholder="All" value="${esc(rollNumber)}" autocomplete="off"></label>
 ${searchbox(search, 'Name, ID or phone', scope + '-search')}
 </div>`;
}

export function rosterMatch(s, scope) {
  const { batchId, rollNumber } = state.roster[scope];
  return (!batchId || s.batchId === batchId) && (!rollNumber || s.rollNumber === Number(rollNumber));
}

export function rosterOrder(a, b) {
  return (
    (a.batch || '').localeCompare(b.batch || '', undefined, { numeric: true }) ||
    a.rollNumber - b.rollNumber
  );
}
