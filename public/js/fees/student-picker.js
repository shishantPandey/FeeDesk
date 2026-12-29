import { $ } from '../core/dom.js';
import { money } from '../core/format.js';
import { state } from '../core/state.js';
import { studentForm } from '../pages/students.js';
import { button, empty, person } from '../ui/components.js';
import { openModal } from '../ui/dialogs.js';
import { rosterFilters, rosterMatch, rosterOrder } from '../ui/roster-filters.js';

export function chooseStudent() {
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

export function studentChoices(q, limit = 25) {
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
