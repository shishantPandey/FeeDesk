export const paperPermissions = {
  buildPaper: 'Create and edit exam drafts',
  schedulePaper: 'Schedule and unschedule exams',
  startPaper: 'Start exams immediately',
  cancelPaper: 'Cancel exams',
  viewResults: 'View exam scores, ranks and analysis',
  publishResults: 'Publish or hide scores (includes viewing results)',
  recoverAttempt: 'Release an active exam connection (includes monitoring)',
  regradePaper: 'Correct private exam keys and regrade (requires answer keys)',
  monitorPaper: 'Monitor attendance and integrity events',
};
export const examPermissions = {
  ...paperPermissions,
  viewQuestions: 'View question bank',
  createQuestion: 'Create and duplicate questions',
  editOwnQuestion: 'Edit own questions',
  editAllQuestions: 'Edit other questions in scope',
  approveQuestion: 'Review and approve questions',
  archiveQuestion: 'Archive and restore questions',
  viewAnswerKeys: 'View other authors’ keys and solutions',
  manageSubjects: 'Manage syllabus in assigned subjects',
  viewExams: 'View examination dashboard',
};
export const settings = {
  types: ['MCQ', 'Integer'],
  difficulties: ['Easy', 'Medium', 'Hard'],
  statuses: ['Draft', 'Pending', 'Changes requested', 'Approved', 'Archived'],
  pageSize: 12,
  maxImageBytes: 512000,
};
export function inScope(auth, field, id) {
  const scope = auth.account[field] || [];
  return auth.isAdmin || scope.includes('*') || scope.includes(String(id));
}
export function questionAccess(auth, q) {
  const own = String(auth.account._id) === q.authorId;
  const keys = own || auth.can('viewAnswerKeys');
  return {
    keys,
    edit:
      q.status !== 'Archived' &&
      ((own && auth.can('editOwnQuestion')) || (keys && auth.can('editAllQuestions'))),
    submit:
      ['Draft', 'Changes requested'].includes(q.status) &&
      (own || (keys && auth.can('editAllQuestions'))),
    review: q.status === 'Pending' && (auth.isAdmin || !own) && keys && auth.can('approveQuestion'),
    archive: auth.can('archiveQuestion'),
    duplicate: keys && auth.can('createQuestion') && q.status !== 'Archived',
  };
}
