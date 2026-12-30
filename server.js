import { createSessions } from './server/auth/sessions.js';
import { host, port } from './server/config.js';
import { connectDatabase } from './server/db/connection.js';
import { handleError } from './server/http/errors.js';
import { installMiddleware } from './server/http/middleware.js';
import { createProtectedRoute } from './server/http/protected-route.js';
import { servePublicFiles } from './server/http/public-files.js';
import { registerAuth } from './server/routes/auth.js';
import { registerBatches } from './server/routes/batches.js';
import { registerFees } from './server/routes/fees.js';
import { registerOverview } from './server/routes/overview.js';
import { registerReports } from './server/routes/reports.js';
import { registerSettings } from './server/routes/settings.js';
import { registerStudentLogins } from './server/routes/student-logins.js';
import { registerStudents } from './server/routes/students.js';
import { registerTeachers } from './server/routes/teachers.js';
import { createRollNumbers } from './server/services/roll-numbers.js';
import { createSchoolData } from './server/services/school-data.js';
import { initializeInstitute } from './server/services/setup.js';
import { createStudentAction } from './server/services/student-actions.js';
import { examRoute } from './server/http/exam-route.js';
import { registerSelection } from './server/exams/selection.js';
import { registerPapers } from './server/routes/papers.js';
import { registerResults } from './server/routes/results.js';
import { registerAttempts } from './server/routes/attempts.js';
import { registerBank } from './server/routes/question-bank.js';
import express from 'express';

const db = await connectDatabase();
const { branding, setupToken } = await initializeInstitute(db);
const sessions = createSessions(db);
const rolls = createRollNumbers(db.students);
const data = createSchoolData(db, rolls);

const app = express();
installMiddleware(app, sessions);
const route = createProtectedRoute(app, sessions, data);
const studentAction = createStudentAction(route, db, rolls);

const exams = examRoute(app, sessions);
registerBank(exams, db);
registerPapers(exams, db);
registerSelection(exams, db);
registerAttempts(exams, db);
registerResults(exams, db);
registerAuth(app, route, db, sessions, branding, setupToken);
registerOverview(route, db, data, branding);
registerSettings(route, db, branding);
registerBatches(route, db, data);
registerTeachers(route, db);
registerStudentLogins(route, db);
registerStudents(route, studentAction, db, data, rolls);
registerFees(route, studentAction, db, data);
registerReports(route, data);

servePublicFiles(app);
app.use(handleError);

const server = app.listen(port, host, () =>
  console.log(
    'FeeDesk is running at http://' +
      (host === '0.0.0.0' ? 'localhost' : host) +
      ':' +
      server.address().port,
  ),
);
