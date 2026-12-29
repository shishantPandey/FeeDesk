import express from 'express';
import { makeLogo, loadStoredLogo, logoSize } from './logo.js';
import { validateForm } from './forms.js';
import { passwordPolicy } from './password-policy.js';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { MongoClient, ObjectId } from 'mongodb';
import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { today, validDate, toPaise } from './dates.js';
import {
  initialize,
  accrue,
  upcoming,
  collect,
  adjust,
  waive,
  viewCycle,
  transfer,
  customRate,
  check,
  clean,
  batchOf,
} from './ledger.js';
import { summary, profile, feePage, report, feeActivity } from './reports.js';

const scrypt = promisify(scryptCallback);
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const production = process.env.NODE_ENV === 'production';
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.jdfhskj0.1:27017/feedesk1';
const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 6000 });
try {
  await client.connect();
} catch (err) {
  console.error('Could not connect to MongoDB. Start the MongoDB service or check MONGODB_URI in .env.');
  process.exit(1);
}
const db = client.db(process.env.MONGODB_DB || 'feedesk1');
const admin = db.collection('admins'),
  sessions = db.collection('sessions'),
  students = db.collection('students'),
  teachers = db.collection('teachers'),
  batches = db.collection('batches');
await Promise.all([
  teachers.createIndex(
    { username: 1 },
    { unique: true, partialFilterExpression: { username: { $type: 'string' } } },
  ),
  sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  students.createIndex({ studentCode: 1 }, { unique: true }),
  students.createIndex({ batchId: 1 }),
  students.createIndex({ nextDue: 1 }),
  students.createIndex(
    { batchId: 1, rollNumber: 1 },
    { unique: true, partialFilterExpression: { rollNumber: { $type: 'number' } } },
  ),
  students.createIndex({ admissionId: 1 }, { unique: true, sparse: true }),
  batches.createIndex({ nameLower: 1 }, { unique: true }),
]);
const setupToken = process.env.SETUP_TOKEN || randomBytes(24).toString('hex');
const existing = await admin.findOne({ _id: 'admin' }, { projection: { 'settings.logo': 1 } });
let publicLogo = await loadStoredLogo(existing?.settings?.logo);
if (!existing) {
  if (production && (!process.env.SETUP_TOKEN || process.env.SETUP_TOKEN.length < 32)) {
    console.error(
      'First production setup needs a private SETUP_TOKEN of at least 32 characters in .env.',
    );
    process.exit(1);
  }
  if (!production)
    console.log(
      '\nFirst-time admin setup. Enter this private code on the setup screen:\n' +
        setupToken +
        '\nDo not share this code. Setup is disabled once an admin exists.\n',
    );
}
const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.set('query parser', 'simple');
app.set('json escape', true);
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(
  helmet({
    frameguard: { action: 'deny' },
    strictTransportSecurity: production ? undefined : false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        objectSrc: ["'none'"],
        connectSrc: ["'self'"],
        formAction: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        upgradeInsecureRequests: production ? [] : null,
      },
    },
  }),
);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const site = req.get('Sec-Fetch-Site');
  if (site && !['same-origin', 'none'].includes(site))
    return fail(res, 403, 'Same-origin requests only.');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-FeeDesk') !== '1')
    return fail(res, 403, 'Invalid request.');
  if (
    Object.entries(req.query).some(
      ([key, value]) =>
        !/^[a-zA-Z][a-zA-Z0-9]*$/.test(key) ||
        ['constructor', 'prototype'].includes(key) ||
        typeof value !== 'string',
    )
  )
    return fail(res, 400, 'Invalid search parameters.');
  next();
});
// Only authenticated admins need a body large enough for a logo canvas.
// The queued handler checks their session again before writing.
app.put(
  '/api/settings',
  rateLimit({
    windowMs: 60000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, 'Too many settings updates. Try again in a minute.'),
  }),
  async (req, res, next) => {
    const session = await sessionFor(req);
    if (!session) return fail(res, 401, 'Please sign in.');
    if (!session.isAdmin) return fail(res, 403, 'Administrator permission required.');
    next();
  },
  express.json({ limit: '200kb', inflate: false }),
);
app.use('/api', express.json({ limit: '64kb', inflate: false }));
const fail = (res, status, message) => res.status(status).json({ error: message });
const hash = (x) => createHash('sha256').update(x).digest('hex');
const safeEqual = (a, b) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));

const validId = (x) => typeof x === 'string' && /^[a-fA-F0-9]{24}$/.test(x);
const id = (x) => new ObjectId(x);

const getCookie = (req) =>
  (req.headers.cookie || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith('feedesk_session='))
    ?.slice(16) || '';
const cookieOpts = {
  httpOnly: true,
  secure: production,
  sameSite: 'strict',
  path: '/',
  maxAge: 1000 * 60 * 60 * 12,
};
async function createSession(res, account) {
  const token = randomBytes(32).toString('hex');
  await sessions.insertOne({
    accountId: account._id,
    version: account.version,
    _id: hash('account:' + token),
    expiresAt: new Date(Date.now() + cookieOpts.maxAge),
  });
  res.cookie('feedesk_session', token, cookieOpts);
}
async function sessionFor(req) {
  const token = getCookie(req);
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await sessions.findOne({
    _id: hash('account:' + token),
    expiresAt: { $gt: new Date() },
  });
  if (!session?.accountId) return null;
  const isAdmin = session.accountId === 'admin';
  const account = await (isAdmin ? admin : teachers).findOne(
    { _id: session.accountId },
    { projection: { 'settings.logo': 0 } },
  );
  if (!account || account.enabled === false || (session.version ?? null) !== (account.version ?? null))
    return null;
  const rights = new Set(account.permissions || []);
  if (['payments', 'correct', 'waive', 'refund', 'totals'].some((k) => rights.has(k)))
    rights.add('fees');
  if (['edit', 'transfer', 'archive', 'fees'].some((k) => rights.has(k))) rights.add('students');
  return {
    account,
    isAdmin,
    can: (k) => isAdmin || rights.has(k),
    user: {
      role: isAdmin ? 'admin' : 'teacher',
      name: account.name,
      username: account.username,
      permissions: [...rights],
    },
  };
}
const permissions = {
  students: 'View students',
  addStudent: 'Add students and set admission fees',
  edit: 'Edit students and monthly rates',
  transfer: 'Transfer students',
  archive: 'Archive students',
  fees: 'View individual fee history',
  payments: 'Collect fees',
  correct: 'Correct payments',
  refund: 'Refund payments',
  waive: 'Waive fees',
  totals: 'View institute totals, fee lists and reports',
  batches: 'Manage batches and rates',
  addTeacher: 'Create teachers without permissions',
};
const access = {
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
  ...Object.fromEntries(
    ['payments', 'transfer', 'archive', 'correct', 'refund', 'waive'].map((k) => [
      'post /students/:id/' + k,
      k,
    ]),
  ),
};
async function credentials(password, min = passwordPolicy.teacher) {
  check(
    typeof password === 'string' && password.trim().length >= min && password.length <= 128,
    'Use a password of ' + min + '–128 characters.',
  );
  const salt = randomBytes(16).toString('hex');
  return {
    salt,
    passwordHash: (await scrypt(password, salt, 64)).toString('hex'),
    version: randomBytes(16).toString('hex'),
  };
}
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
    branding: { siteName, subtitle, logo: authenticated ? undefined : publicLogo },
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
    return fail(res, 400, 'Use 3–40 letters, digits, periods, underscores or hyphens for the username.');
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
  const candidate = (
    await scrypt(password, account?.salt || '00000000000000000000000000000000', 64)
  ).toString('hex');
  if (!account || !safeEqual(candidate, account.passwordHash) || !safeEqual(username, account.username))
    return fail(res, 401, 'Incorrect username or password.');
  await createSession(res, account);
  res.json({ ok: true });
});
app.post('/api/logout', async (req, res) => {
  validateForm('post /logout', req.body);
  const token = getCookie(req);
  if (token) await sessions.deleteOne({ _id: hash('account:' + token) });
  res.clearCookie('feedesk_session', {
    httpOnly: true,
    secure: production,
    sameSite: 'strict',
    path: '/',
  });
  res.json({ ok: true });
});
app.post('/api/password', loginLimit);
route('post', '/password', async (req, res) => {
  const { account, isAdmin } = req.auth;
  const { currentPassword, password } = req.body;

  check(
    typeof currentPassword === 'string' &&
      currentPassword.length <= 128 &&
      safeEqual((await scrypt(currentPassword, account.salt, 64)).toString('hex'), account.passwordHash),
    'Incorrect current password.',
  );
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

// One local process serializes calendar rollovers and writes that refer to other
// collections. Each financial change is a single, version-checked MongoDB write.
let queue = Promise.resolve(),
  cache = null,
  syncedDay;
async function batchMap() {
  return new Map((await batches.find().sort({ name: 1 }).toArray()).map((b) => [String(b._id), b]));
}
// The route queue serializes admissions and transfers. Rebuild the high-water
// marks once on startup, including archived students and past enrolments.
const lastRoll = new Map();
function rememberRoll(batchId, number) {
  const key = String(batchId);
  if (Number.isInteger(number)) lastRoll.set(key, Math.max(number, lastRoll.get(key) || 0));
}
const nextRoll = (batchId) => (lastRoll.get(String(batchId)) || 0) + 1;
async function initializeRolls() {
  const unnumbered = [];
  const cursor = students
    .find({}, { projection: { batchId: 1, rollNumber: 1, transfers: 1 } })
    .sort({ joiningDate: 1, createdAt: 1, _id: 1 });
  for await (const s of cursor) {
    rememberRoll(s.batchId, s.rollNumber);
    for (const t of s.transfers || []) rememberRoll(t.fromId, t.fromRollNumber);
    if (!s.rollNumber) unnumbered.push(s);
  }
  const writes = [];
  for (const s of unnumbered) {
    const assigned = new Map();
    function numberFor(batchId) {
      const key = String(batchId);
      if (!assigned.has(key)) {
        const number = nextRoll(batchId);
        assigned.set(key, number);
        rememberRoll(batchId, number);
      }
      return assigned.get(key);
    }
    const fields = { rollNumber: numberFor(s.batchId) };
    // Old transfers predate roll numbers. Give the same student one stable
    // identity in every batch, including when they transfer back.
    for (const [i, t] of (s.transfers || []).entries())
      fields['transfers.' + i + '.fromRollNumber'] = numberFor(t.fromId);
    writes.push({ updateOne: { filter: { _id: s._id, rollNumber: null }, update: { $set: fields } } });
  }
  if (writes.length) await students.bulkWrite(writes);
}
async function synchronize(day) {
  if (!syncedDay) await initializeRolls();
  const map = await batchMap();
  const pending = students.find({ nextDue: { $lte: day } });
  let writes = [];
  for await (const s of pending) {
    accrue(s, batchOf(s, map), day);
    const { ledger, nextDue } = s;
    writes.push({
      updateOne: {
        filter: { _id: s._id, rev: s.rev },
        update: { $set: { ledger, nextDue }, $inc: { rev: 1 } },
      },
    });
    if (writes.length === 100) {
      await students.bulkWrite(writes);
      writes = [];
    }
  }
  if (writes.length) await students.bulkWrite(writes);
  cache = null;
  syncedDay = day;
}
function route(method, path, handler) {
  app[method]('/api' + path, (req, res, next) => {
    const run = queue.then(async () => {
      req.auth = await sessionFor(req);
      if (!req.auth) return fail(res, 401, 'Please sign in.');
      const rule = access[method + ' ' + path];
      if (!req.auth.isAdmin && rule !== true && (!rule || !req.auth.can(rule)))
        return fail(res, 403, 'Administrator permission required.');
      if (method !== 'get')
        validateForm(method + ' ' + path, method === 'delete' && req.body === undefined ? {} : req.body);
      const day = today();
      if (day !== syncedDay) await synchronize(day);
      if (method !== 'get') cache = null;
      await handler(req, res, day);
    });
    queue = run.catch(next);
  });
}
async function snapshot(day) {
  if (!cache || Date.now() - cache.time > 60000) {
    const [list, batchList, teacherList] = await Promise.all([
      students
        .find({}, { projection: { requests: 0, admissionHash: 0 } })
        .sort({ name: 1 })
        .toArray(),
      batchMap(),
      teachers
        .find(
          {},
          {
            projection: {
              name: 1,
              username: 1,
              permissions: 1,
              enabled: 1,
              subject: 1,
              email: 1,
              phone: 1,
            },
          },
        )
        .sort({ name: 1 })
        .toArray(),
    ]);
    cache = { ...summary(list, batchList, teacherList, day), time: Date.now(), list };
  }
  return cache;
}
function objectId(key) {
  check(validId(key), 'Invalid record ID.');
  return id(key);
}
async function lookup(collection, key) {
  const result = await collection.findOne({ _id: objectId(key) });
  check(result, 'This record no longer exists. Refresh the page.', 404);
  return result;
}
function submission(body) {
  check(
    typeof body.submissionId === 'string' &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.submissionId),
    'Reopen the form and submit again.',
  );
  return body.submissionId;
}
const conflict =
  'This submission was already saved with different details. Refresh before making another entry.';
const stale = 'This student has changed. Reopen their details to continue.';
route('get', '/data', async (req, res, day) => {
  const { user, can, isAdmin } = req.auth;
  const account = isAdmin
    ? req.auth.account
    : await admin.findOne(
        { _id: 'admin' },
        { projection: { 'settings.siteName': 1, 'settings.subtitle': 1 } },
      );
  const data = (await snapshot(day)).data;
  const settings = { ...account?.settings, logo: publicLogo };
  if (isAdmin) return res.json({ ...data, user, settings, permissions, logoCanvasSize: logoSize });
  const { siteName, subtitle, logo } = settings;
  res.json({
    user,
    today: day,
    settings: { siteName, subtitle, logo },
    teachers: [],
    batches: can('students') || can('addStudent') || can('batches') ? data.batches : [],
    students: !can('students')
      ? []
      : can('fees')
        ? data.students
        : data.students.map(({ total, ...student }) => student),
    ...(can('totals')
      ? { metrics: data.metrics, recent: data.recent.map(({ actor, ...entry }) => entry) }
      : {}),
  });
});
route('put', '/settings', async (req, res) => {
  const { siteName, subtitle, displayName, logo, logoPixels } = req.body;
  check(
    logo === undefined || (logo === '' && logoPixels === undefined),
    'Choose the logo from Settings.',
  );
  const settings = {
    siteName: clean(siteName, 60),
    subtitle: clean(subtitle, 80),
    displayName: clean(displayName, 60),
  };
  const update = Object.fromEntries(
    Object.entries(settings).map(([key, value]) => ['settings.' + key, value]),
  );
  if (logoPixels !== undefined) update['settings.logo'] = await makeLogo(logoPixels);
  else if (logo === '') update['settings.logo'] = '';
  await admin.updateOne({ _id: 'admin' }, { $set: update });
  publicLogo = update['settings.logo'] ?? publicLogo;
  res.json({ settings: { ...settings, logo: publicLogo } });
});
route('get', '/fees', async (req, res, day) => res.json(feePage(await snapshot(day), req.query)));
route('get', '/reports', async (req, res, day) => {
  const { from, to } = req.query;
  check(validDate(from) && validDate(to) && from <= to, 'Choose a valid start and end date.');
  res.json(report((await snapshot(day)).list, day, from, to));
});
// Admin only. No teacher permission grants access to the staff activity log.
route('get', '/reports/activity', async (req, res, day) => {
  const { from, to } = req.query;
  check(validDate(from) && validDate(to) && from <= to, 'Choose a valid start and end date.');
  res.json(feeActivity((await snapshot(day)).list, req.query));
});
route('get', '/batches', async (req, res, day) =>
  res.json({ batches: (await snapshot(day)).data.batches }),
);
function batchFields(body) {
  const name = clean(body.name, 80),
    batchClass = clean(body.batchClass, 20).replace(/(?:st|nd|rd|th)$/i, '');
  const monthlyFeePaise = toPaise(body.monthlyFee);
  check(name && /^(?:[1-9]|1[0-2])$/.test(batchClass), 'Enter a batch name and class from 1 to 12.');
  check(monthlyFeePaise, 'Enter a positive monthly fee.');
  return { name, nameLower: name.toLowerCase(), batchClass, monthlyFeePaise };
}
route('post', '/batches', async (req, res) => {
  const fields = batchFields(req.body);
  const result = await batches.insertOne({
    ...fields,
    feeHistory: [{ monthlyFeePaise: fields.monthlyFeePaise, effectiveAt: '1900-01-01' }],
    createdAt: new Date(),
  });
  res.status(201).json({ id: result.insertedId });
});
route('patch', '/batches/:id', async (req, res, day) => {
  const batch = await lookup(batches, req.params.id),
    fields = batchFields(req.body);
  if (batch.monthlyFeePaise !== fields.monthlyFeePaise) {
    fields.feeHistory = batch.feeHistory?.length
      ? batch.feeHistory
      : [{ monthlyFeePaise: batch.monthlyFeePaise, effectiveAt: '1900-01-01' }];
    fields.feeHistory.push({ monthlyFeePaise: fields.monthlyFeePaise, effectiveAt: day });
  }
  await batches.updateOne({ _id: batch._id }, { $set: fields });
  res.json({ ok: true });
});
route('delete', '/batches/:id', async (req, res) => {
  const batchId = objectId(req.params.id);
  const used = await students.findOne(
    { $or: [{ batchId }, { 'transfers.fromId': batchId }, { 'ledger.batchId': batchId }] },
    { projection: { _id: 1 } },
  );
  check(!used, 'This batch has current or historical enrolments and must be kept.', 409);
  const result = await batches.deleteOne({ _id: batchId });
  check(result.deletedCount, 'Batch not found.', 404);
  res.json({ ok: true });
});

function contact(body) {
  const name = clean(body.name),
    phone = clean(body.phone, 30);
  check(name, 'Name is required.');
  check(
    !phone || (/^[+() .0-9-]+$/.test(phone) && phone.replace(/\D/g, '').length >= 6),
    'Enter a valid phone number or leave it empty.',
  );
  return { name, phone };
}
const studentFields = (body) => ({ ...contact(body), guardian: clean(body.guardian) });
async function teacherFields(req, old = {}) {
  const body = req.body;
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  check(
    /^[a-z0-9_.-]{3,40}$/.test(username),
    'Use 3–40 letters, digits, periods, underscores or hyphens for the username.',
  );
  check(
    !(await admin.findOne({ username })) &&
      !(await teachers.findOne({ username, ...(old._id ? { _id: { $ne: old._id } } : {}) })),
    'Username already taken.',
    409,
  );
  const rights = body.permissions ?? old.permissions ?? [];
  check(
    Array.isArray(rights) && rights.every((k) => typeof k === 'string' && Object.hasOwn(permissions, k)),
    'Invalid permissions.',
  );
  check(
    req.auth.isAdmin || (!rights.length && !body.role && body.enabled === undefined),
    'Only admins can set access.',
    403,
  );
  const enabled = body.enabled ?? old.enabled ?? true;
  check(typeof enabled === 'boolean', 'Invalid access setting.');
  const changes =
    !old.passwordHash || body.password
      ? await credentials(body.password)
      : enabled !== old.enabled
        ? { version: randomBytes(16).toString('hex') }
        : {};

  const email = clean(body.email, 100);
  check(
    !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'Enter a valid email address or leave it empty.',
  );
  return {
    username,
    enabled,
    permissions: [...new Set(rights)],
    ...changes,
    ...contact(body),
    subject: clean(body.subject, 80),
    email,
  };
}
route('post', '/teachers', async (req, res) => {
  const r = await teachers.insertOne({ ...(await teacherFields(req)), createdAt: new Date() });
  res.status(201).json({ id: r.insertedId });
});
route('patch', '/teachers/:id', async (req, res) => {
  const r = await teachers.updateOne(
    { _id: objectId(req.params.id) },
    { $set: await teacherFields(req, await lookup(teachers, req.params.id)) },
  );
  check(r.matchedCount, 'Teacher not found.', 404);
  res.json({ ok: true });
});
route('delete', '/teachers/:id', async (req, res) => {
  const r = await teachers.deleteOne({ _id: objectId(req.params.id) });
  check(r.deletedCount, 'Teacher not found.', 404);
  res.json({ ok: true });
});

route('post', '/students', async (req, res, day) => {
  const body = req.body,
    admissionId = submission(body),
    admissionHash = hash(JSON.stringify(body));
  const old = await students.findOne(
    { admissionId },
    { projection: { admissionHash: 1, rollNumber: 1 } },
  );
  if (old) {
    check(old.admissionHash === admissionHash, conflict, 409);
    return res.json({ id: old._id, replayed: true, rollNumber: old.rollNumber });
  }
  const { joiningDate } = body;
  check(validDate(joiningDate) && joiningDate <= day, 'Choose a joining date from 1900 through today.');
  const batch = await lookup(batches, body.batchId);
  check(
    body.batchFeePaise === undefined || batch.monthlyFeePaise === body.batchFeePaise,
    'The batch fee has changed. Refresh the page.',
    409,
  );
  const studentCode = 'ST-' + randomBytes(6).toString('hex').toUpperCase();
  const s = initialize({
    ...studentFields(body),
    studentCode,
    rollNumber: nextRoll(batch._id),
    joiningDate,
    admissionId,
    admissionHash,
    createdAt: new Date(),
    archivedAt: null,
    batchId: batch._id,
    batch: batch.name,
    monthlyFeePaise: batch.monthlyFeePaise,
    customFeePaise: customRate(body.customFee, batch),
  });
  accrue(s, batch, day);
  const r = await students.insertOne(s);
  rememberRoll(s.batchId, s.rollNumber);
  res.status(201).json({ id: r.insertedId, rollNumber: s.rollNumber });
});
route('get', '/students/:id', async (req, res, day) => {
  const s = await lookup(students, req.params.id),
    map = await batchMap();
  const months = Math.min(Math.max(Number.parseInt(req.query.months, 10) || 12, 1), 120);
  if (!req.auth.can('fees')) return res.json({ ...profile(s, map), today: day });
  if (!req.auth.isAdmin) {
    for (const entry of [...s.waivers, ...s.payments]) {
      delete entry.actor;
      for (const change of [...(entry.refunds || []), ...(entry.corrections || [])]) delete change.actor;
    }
  }
  res.json({
    ...profile(s, map),
    transfers: s.transfers,
    payments: s.payments,
    waivers: s.waivers,
    cycles: s.ledger.map((c) => viewCycle(s, c, day)),
    future: upcoming(s, batchOf(s, map), day, months).map((c) => viewCycle(s, c, day)),
    today: day,
  });
});

function studentAction(kind, handler) {
  route(
    kind === 'edit' ? 'patch' : 'post',
    '/students/:id' + (kind === 'edit' ? '' : '/' + kind),
    async (req, res, day) => {
      const body = req.body,
        s = await lookup(students, req.params.id);
      const key = submission(body),
        fingerprint = hash(kind + JSON.stringify(body));
      const previous = s.requests.find((r) => r.key === key);
      if (previous) {
        check(previous.fingerprint === fingerprint, conflict, 409);
        return res.json({ ok: true, replayed: true });
      }
      check(s.rev === body.rev, stale, 409);
      const { account, isAdmin } = req.auth;
      const actor = {
        id: String(account._id),
        username: account.username,
        name: isAdmin ? account.settings?.displayName || 'Administrator' : account.name,
      };
      await handler(s, body, day, actor);
      s.requests.push({ key, fingerprint });
      const rev = s.rev++;
      const result = await students.replaceOne({ _id: s._id, rev }, s);
      check(result.matchedCount, stale, 409);
      rememberRoll(s.batchId, s.rollNumber);
      res.json({ ok: true, ...(kind === 'transfer' ? { rollNumber: s.rollNumber } : {}) });
    },
  );
}
studentAction('edit', async (s, body) => {
  Object.assign(s, studentFields(body));
  if (!s.archivedAt && Object.hasOwn(body, 'customFee')) {
    const batch = await lookup(batches, String(s.batchId));
    s.customFeePaise = customRate(body.customFee, batch, s.customFeePaise);
  }
});
studentAction('transfer', async (s, body, day) => {
  const to = await lookup(batches, body.batchId);
  check(
    body.batchFeePaise === undefined || body.batchFeePaise === to.monthlyFeePaise,
    'The new batch fee has changed. Refresh the page.',
    409,
  );
  transfer(
    s,
    await batches.findOne({ _id: s.batchId }),
    to,
    body.keepCustom === true,
    day,
    nextRoll(to._id),
  );
});
studentAction('archive', (s, body, day) => {
  check(!s.archivedAt, 'This student is already archived.', 409);
  s.archivedAt = day;
  s.nextDue = null;
});
studentAction('payments', async (s, body, day, actor) => {
  collect(s, await batches.findOne({ _id: s.batchId }), body, day, actor);
});
studentAction('waive', waive);
for (const kind of ['refund', 'correct'])
  studentAction(kind, (s, body, day, actor) => adjust(s, kind, body, day, actor));

app.use('/api', (_req, res) => fail(res, 404, 'Not found.'));
app.get('/healthz', (_req, res) => res.set('Cache-Control', 'no-store').json({ ok: true }));
app.get(
  ['/', '/index.html', '/styles.css', '/app.js'],
  express.static(fileURLToPath(new URL('./public', import.meta.url)), {
    maxAge: 0,
    dotfiles: 'ignore',
    redirect: false,
  }),
);
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === 11000)
    return fail(
      res,
      409,
      err.keyPattern?.nameLower
        ? 'A batch with that name already exists.'
        : 'This record already exists. Refresh the page.',
    );
  if (err.status === 415) return fail(res, 415, 'Unsupported encoding.');
  if (err instanceof URIError) return fail(res, 400, 'Invalid path.');
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'Invalid request.');
  if (err.status === 413) return fail(res, 413, 'The request is too large.');
  if (err.expose && err.status && err.status < 500) return fail(res, err.status, err.message);
  console.error('Request failed', err.name, err.code || '');
  fail(res, 500, 'Could not complete the request. Check the connection and try again.');
});
const server = app.listen(port, host, () =>
  console.log(
    'FeeDesk is running at http://' +
      (host === '0.0.0.0' ? 'localhost' : host) +
      ':' +
      server.address().port,
  ),
);
