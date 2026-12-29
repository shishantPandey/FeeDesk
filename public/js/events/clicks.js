import { api, loadDetail } from '../core/api.js';
import { $ } from '../core/dom.js';
import { reloadView } from '../core/session.js';
import { state } from '../core/state.js';
import { adjustmentForm } from '../fees/adjustments.js';
import { payForm, showMoreMonths } from '../fees/collection.js';
import { profileActions } from '../pages/student-profile.js';
import { manageLogin } from '../student-profile/manage-login.js';
import { profilePath } from '../core/router.js';
import { chooseStudent, studentChoices } from '../fees/student-picker.js';
import { batchForm } from '../pages/batches.js';
import { toggleMonths } from '../pages/fees.js';
import { showAuth } from '../pages/login.js';
import { resetBranding } from '../pages/settings.js';
import { loadActivity } from '../pages/staff-activity.js';
import { studentForm, transferForm } from '../pages/students.js';
import { teacherForm } from '../pages/teachers.js';
import { closeModal, inlineError } from '../ui/dialogs.js';
import {
  followRoute,
  navigate,
  openBatchList,
  render,
  showMobileMenu,
  showPage,
} from '../ui/navigation.js';
import { askForConfirmation, confirmChange } from './confirmations.js';

export async function onClick(e) {
  const link = e.target.closest('a[data-route]');
  if (link) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!state.saving) followRoute(link.hash);
    return;
  }
  const el = e.target.closest('[data-action]');
  if (!el || state.saving) return;
  ++state.detailToken;
  const { action, id } = el.dataset;
  if (state.profile && ['transfer', 'archive-student', 'correct', 'refund'].includes(action))
    state.detail = state.profile;
  try {
    switch (action) {
      case 'reset-settings':
      case 'remove-logo':
        resetBranding(action);
        break;
      case 'reload':
        location.reload();
        break;
      case 'refresh':
        state.saving = true;
        await reloadView();
        break;
      case 'batch-students':
      case 'batch-fees':
        openBatchList(action, id);
        break;
      case 'mobile-menu':
        showMobileMenu();
        break;
      case 'view-dues':
      case 'navigate':
        navigate(action, id);
        break;
      case 'activity-page':
        $('#activity').scrollIntoView({ block: 'start' });
        await loadActivity(Number(id));
        break;
      case 'page':
        await showPage(id);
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
        followRoute(profilePath(id, action === 'payment-history' ? 'payments' : 'overview'));
        break;
      case 'profile-more':
        profileActions(state.profile);
        break;
      case 'manage-login':
        await manageLogin(state.profile);
        break;
      case 'transfer':
        transferForm(state.detail);
        break;
      case 'pay': {
        const [studentId, start] = id.split('|');
        payForm(await loadDetail(studentId, 120), start);
        break;
      }

      case 'more-months':
        showMoreMonths(id);
        break;
      case 'waive': {
        const [studentId, start] = id.split('|');
        state.detail = state.profile?._id === studentId ? state.profile : await loadDetail(studentId);
        adjustmentForm('waive', start);
        break;
      }
      case 'correct':
      case 'refund':
        adjustmentForm(action, id);
        break;

      case 'toggle-months':
        toggleMonths(el);
        break;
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
      case 'archive-student':
      case 'remove-teacher':
        askForConfirmation(action, id);
        break;
      case 'confirm-delete-batch':
      case 'confirm-remove':
      case 'confirm-archive':
        await confirmChange(action, id, el);
        break;
    }
  } catch (err) {
    if (!err.cancelled) inlineError(err);
  } finally {
    state.saving = false;
    el.disabled = false;
  }
}
