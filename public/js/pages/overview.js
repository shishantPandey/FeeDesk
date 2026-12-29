import { countText, date, money } from '../core/format.js';
import { can } from '../core/permissions.js';
import { state, student } from '../core/state.js';
import { actorLine } from '../fees/display.js';
import { button, empty, headline, metric, person } from '../ui/components.js';
import { batchFilter } from '../ui/roster-filters.js';

export function dashboard() {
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
