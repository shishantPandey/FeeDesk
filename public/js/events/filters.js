import { $, body } from '../core/dom.js';
import { countText } from '../core/format.js';
import { state } from '../core/state.js';
import { updateSelection } from '../fees/collection.js';
import { studentChoices } from '../fees/student-picker.js';
import { loadFees } from '../pages/fees.js';
import { previewSettings } from '../pages/settings.js';
import { loadActivity } from '../pages/staff-activity.js';
import { ratePreview, studentRows, studentTable } from '../pages/students.js';
import { teacherRows, teacherTable } from '../pages/teachers.js';
import { pager, portion } from '../ui/components.js';

function refreshRoster(scope) {
  if (scope === 'choose') {
    studentChoices($('#choose-search').value);
    return;
  }
  state.pageNo = 1;
  if (scope === 'fee' || scope === 'overview') {
    clearTimeout(state.searchTimer);
    loadFees();
  } else listResults();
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

export function onInput(e) {
  if (e.target.form?.id === 'settings-form') previewSettings(e.target.form);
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
    ++state.pendingView;
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(loadFees, 150);
    return;
  }
  if (id === 'student-search') state.studentSearch = value;
  else if (id === 'teacher-search') state.teacherSearch = value;
  else return;
  state.pageNo = 1;
  listResults();
}

export function onChange(e) {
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
}
