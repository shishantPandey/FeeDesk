import { credentials, safeEqual, verifyPassword } from '../auth/passwords.js';
import { passwordPolicy } from '../config.js';
import { fail } from '../http/errors.js';
import { check, clean } from '../validation/fields.js';
import { validateForm } from '../validation/forms.js';
import { rateLimit } from 'express-rate-limit';

export function registerAuth(
  app,
  route,
  { admin, teachers, sessions },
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
    const username = clean(req.body.username, 40).toLowerCase();
    const password = req.body.password;
    if (typeof password !== 'string' || password.length > 128)
      return fail(res, 401, 'Incorrect username or password.');
    const account =
      (await admin.findOne({ _id: 'admin', username }, { projection: { settings: 0 } })) ||
      (await teachers.findOne({ username, enabled: { $ne: false } }));
    if (!(await verifyPassword(password, account)) || !safeEqual(username, account.username))
      return fail(res, 401, 'Incorrect username or password.');
    await createSession(res, account);
    res.json({ ok: true });
  });

  app.post('/api/logout', async (req, res) => {
    validateForm('post /logout', req.body);

    await endSession(req, res);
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
