import { state } from './state.js';

export const isAdmin = () => state.data?.user.role === 'admin';
export const can = (key) => isAdmin() || state.data?.user.permissions.includes(key);
export const actions = {
  'add-student': 'addStudent',
  'edit-student': 'edit',
  'manage-login': 'manageStudentLogin',
  'archive-student': 'archive',
  transfer: 'transfer',
  'choose-student': 'payments',
  pay: 'payments',
  waive: 'waive',
  correct: 'correct',
  refund: 'refund',
  'add-teacher': 'addTeacher',
  'edit-teacher': 'admin',
  'batch-students': 'students',
  'batch-fees': 'totals',
  'add-batch': 'batches',
  'edit-batch': 'batches',
  'delete-batch': 'batches',
};
export const visiblePage = (key) =>
  ['dashboard', 'settings'].includes(key) ||
  can({ exams:'viewExams', fees: 'totals', reports: 'totals', teachers: 'addTeacher' }[key] || key);
