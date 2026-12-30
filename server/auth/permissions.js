import { examPermissions, paperPermissions } from '../exams/config.js';
export const permissions = {
  ...examPermissions,
  students: 'View students',
  addStudent: 'Add students and set admission fees',
  edit: 'Edit students and monthly rates',
  transfer: 'Transfer students',
  archive: 'Archive students',
  manageStudentLogin: 'Manage student login and passwords',
  fees: 'View individual fee history',
  payments: 'Collect fees',
  correct: 'Correct payments',
  refund: 'Refund payments',
  waive: 'Waive fees',
  totals: 'View institute totals, fee lists and reports',
  batches: 'Manage batches and rates',
  addTeacher: 'Create teachers without permissions',
};
export const access = {
  'get /data': true,
  'post /password': true,
  'get /fees': 'totals',
  'get /reports': 'totals',
  'get /batches': 'batches',
  'post /batches': 'batches',
  'patch /batches/:id': 'batches',
  'delete /batches/:id': 'batches',
  'post /teachers': 'addTeacher',
  'post /students': 'addStudent',
  'get /students/:id': 'students',
  'patch /students/:id': 'edit',
  'get /students/:id/login': 'manageStudentLogin',
  'patch /students/:id/login': 'manageStudentLogin',

  ...Object.fromEntries(
    ['payments', 'transfer', 'archive', 'correct', 'refund', 'waive'].map((k) => [
      'post /students/:id/' + k,
      k,
    ]),
  ),
};

export function effectivePermissions(account) {
  const rights = new Set(account.permissions || []);
  if (['payments', 'correct', 'waive', 'refund', 'totals'].some((k) => rights.has(k)))
    rights.add('fees');
  if (['edit', 'transfer', 'archive', 'fees', 'manageStudentLogin'].some((k) => rights.has(k))) {
    rights.add('students');
  }
  if (
    Object.keys(examPermissions).some(
      (k) =>
        rights.has(k) &&
        !Object.hasOwn(paperPermissions, k) &&
        !['viewExams', 'manageSubjects'].includes(k),
    )
  )
    rights.add('viewQuestions');
  if (rights.has('recoverAttempt')) rights.add('monitorPaper');
  if (rights.has('regradePaper')) rights.add('viewResults');
  if (rights.has('publishResults')) rights.add('viewResults');
  if (rights.has('buildPaper')) rights.add('viewQuestions');
  if (Object.keys(paperPermissions).some((k) => rights.has(k))) rights.add('viewExams');
  if (rights.has('viewQuestions') || rights.has('manageSubjects')) rights.add('viewExams');
  return rights;
}
