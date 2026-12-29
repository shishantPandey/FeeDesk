import { credentials, safeEqual, verifyPassword } from '../auth/passwords.js';
import { passwordPolicy } from '../config.js';
import { fail } from '../http/errors.js';
import { check, clean, validateStaffUsername } from '../validation/fields.js';
import { validateForm } from '../validation/forms.js';
import { rateLimit } from 'express-rate-limit';

export function registerAuth(
  app,
  route,
  { admin, teachers, sessions, students, studentAccounts, batches },
  { sessionFor, createSession, endSession },
  branding,
  setupToken,
) {
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, 'Too many attempts. Please wait 15 minutes and try again.'),
  });

  app.get('/api/auth', async (req, res) => {
    const session = await sessionFor(req);
    const authenticated = !!session;
    const account =
      !authenticated &&
      (await admin.findOne(
        { _id: 'admin' },
        { projection: { 'settings.siteName': 1, 'settings.subtitle': 1 } },
      ));
    const { siteName, subtitle } = account?.settings || {};
    res.json({
      authenticated,
      passwordPolicy,
      user: session?.user,
      setupRequired: !authenticated && !account,
      branding: { siteName, subtitle, logo: authenticated ? undefined : branding.logo },
    });
  });

  app.post('/api/setup', loginLimit, async (req, res) => {
    validateForm('post /setup', req.body);
    if (await admin.findOne({ _id: 'admin' }))
      return fail(res, 403, 'Admin setup has already been completed.');
    const { username, password, token } = req.body;
    if (typeof token !== 'string' || !safeEqual(token, setupToken))
      return fail(res, 403, 'Incorrect private setup code.');
    if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,40}$/.test(username))
      return fail(
        res,
        400,
        'Use 3–40 letters, digits, periods, underscores or hyphens for the username.',
      );
    validateStaffUsername(username);
    if (await teachers.findOne({ username: username.toLowerCase() }))
      return fail(res, 409, 'Username already taken.');
    const login = await credentials(password, passwordPolicy.admin);
    try {
      await admin.insertOne({
        _id: 'admin',
        username: username.toLowerCase(),
        ...login,
        createdAt: new Date(),
      });
    } catch (e) {
      if (e.code === 11000) return fail(res, 409, 'Admin already exists. Sign in.');
      throw e;
    }
    await createSession(res, { _id: 'admin', version: login.version });
    res.json({ ok: true });
  });

  app.post('/api/login', loginLimit, async (req, res) => {
    validateForm('post /login', req.body);

    const username = clean(req.body.username, 40);
    const password = req.body.password;

    const studentLogin = req.body.studentLogin === 'yes';

    if (typeof password !== 'string' || password.length > 128) {
      return fail(res, 401, 'Incorrect username or password.');
    }

    // Student login
    if (studentLogin) {
      const student = await students.findOne(
        {
          studentCode: username.toUpperCase(),
          archivedAt: null,
        },
        {
          projection: {
            _id: 1,
          },
        },
      );

      const account = student
        ? await studentAccounts.findOne({
            _id: student._id,
            enabled: true,
          })
        : null;

      if (!(await verifyPassword(password, account))) {
        return fail(res, 401, 'Incorrect username or password.');
      }

      await createSession(res, account, 'student');

      return res.json({
        ok: true,
        role: 'student',
      });
    }

    // Administrator and teacher login
    const staffUsername = username.toLowerCase();

    const account =
      (await admin.findOne(
        {
          _id: 'admin',
          username: staffUsername,
        },
        {
          projection: { settings: 0 },
        },
      )) ||
      (await teachers.findOne({
        username: staffUsername,
        enabled: { $ne: false },
      }));

    if (!(await verifyPassword(password, account)) || !safeEqual(staffUsername, account.username)) {
      return fail(res, 401, 'Incorrect username or password.');
    }

    await createSession(res, account);

    res.json({
      ok: true,
      role: account._id === 'admin' ? 'admin' : 'teacher',
    });
  });

  app.post('/api/logout', async (req, res) => {
    validateForm('post /logout', req.body);

    await endSession(req, res);
    res.json({ ok: true });
  });
  app.get('/api/student/profile', async (req, res) => {
    const auth = await sessionFor(req);
    if (!auth) return fail(res, 401, 'Please sign in.');
    if (!auth.isStudent) return fail(res, 403, 'Student access required.');
    const [batch, institute] = await Promise.all([
      batches.findOne({ _id: auth.student.batchId }, { projection: { name: 1, batchClass: 1 } }),
      admin.findOne(
        { _id: 'admin' },
        { projection: { 'settings.siteName': 1, 'settings.subtitle': 1 } },
      ),
    ]);
    res.json({
      batch: batch?.name,
      batchClass: batch?.batchClass,
      joiningDate: auth.student.joiningDate,
      branding: { ...institute?.settings, logo: branding.logo },
    });
  });

  app.post('/api/student/password', loginLimit, async (req, res) => {
    const auth = await sessionFor(req);

    if (!auth) {
      return fail(res, 401, 'Please sign in.');
    }

    if (!auth.isStudent) {
      return fail(res, 403, 'Student access required.');
    }

    validateForm('post /student/password', req.body);

    const { currentPassword, password } = req.body;

    const account = await studentAccounts.findOne({
      _id: auth.account._id,
      enabled: true,
      version: auth.account.version,
    });

    if (!account) {
      return fail(res, 401, 'Please sign in again.');
    }

    check(await verifyPassword(currentPassword, account), 'Incorrect current password.');

    check(currentPassword !== password, 'New password must be different from your current password.');

    const update = await credentials(password, passwordPolicy.student);

    const result = await studentAccounts.updateOne(
      {
        _id: account._id,
        version: account.version,
        enabled: true,
      },
      {
        $set: {
          ...update,
          mustChangePassword: false,
        },
      },
    );

    check(result.matchedCount, 'Account information changed. Please sign in again.', 409);

    await sessions.deleteMany({
      accountId: account._id,
      role: 'student',
      version: account.version,
    });

    await createSession(res, { _id: account._id, ...update }, 'student');

    res.json({ ok: true });
  });
  app.post('/api/password', loginLimit);

  route('post', '/password', async (req, res) => {
    const { account, isAdmin } = req.auth;
    const { currentPassword, password } = req.body;

    check(await verifyPassword(currentPassword, account), 'Incorrect current password.');
    const update = await credentials(password, isAdmin ? passwordPolicy.admin : passwordPolicy.teacher);
    const result = await (isAdmin ? admin : teachers).updateOne(
      { _id: account._id, passwordHash: account.passwordHash },
      { $set: update },
    );
    check(result.matchedCount, 'Sign in again.', 409);
    await sessions.deleteMany({ accountId: account._id });
    await createSession(res, { _id: account._id, ...update });
    res.json({ ok: true });
  });
}
