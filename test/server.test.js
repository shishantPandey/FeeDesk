import test from 'node:test';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { today, monthBoundary } from '../server/fees/dates.js';

const host = '127.0.0.1';
const mongo = process.env.FEEDESK_TEST_MONGOD || 'C:/Program Files/MongoDB/Server/9.0/bin/mongod.exe';
async function freePort() {
  const listener = createServer().listen(0, host);
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode || !child.pid) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}

test(
  'standalone MongoDB storage, retry safety, concurrent payments and reports',
  { skip: !existsSync(mongo) && 'Set FEEDESK_TEST_MONGOD to the mongod executable', timeout: 45000 },
  async (t) => {
    const tmp = realpathSync(tmpdir()),
      dir = mkdtempSync(join(tmp, 'feedesk-integration-'));
    const mongoPort = await freePort();
    const uri = 'mongodb://' + host + ':' + mongoPort;
    const proc = spawn(
      mongo,
      [
        '--port',
        String(mongoPort),
        '--dbpath',
        dir,
        '--bind_ip',
        host,
        '--logpath',
        join(dir, 'mongo.log'),
        '--wiredTigerCacheSizeGB',
        '0.25',
      ],
      { windowsHide: true, stdio: 'ignore' },
    );
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 12000 });
    const dbName = 'feedesk_test_' + randomBytes(8).toString('hex');
    const db = client.db(dbName);
    let server,
      verified = false;
    try {
      const options = await client.db('admin').command({ getCmdLineOpts: 1 });
      assert.equal(resolve(options.parsed.storage.dbPath), dir);
      verified = true;
      const appPort = await freePort(),
        base = 'http://' + host + ':' + appPort + '/api';
      const token = randomUUID(),
        username = 'testAdmin',
        password = randomUUID();
      async function launch() {
        server = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'inherit'],
          env: {
            ...process.env,
            HOST: host,
            PORT: String(appPort),
            MONGODB_URI: uri,
            MONGODB_DB: dbName,
            SETUP_TOKEN: token,
            TRUST_PROXY: '0',
            NODE_ENV: 'test',
            MIN_PASSWORD_LENGTH: '5',
          },
        });
        let ready = false;
        server.stdout.on('data', (chunk) => {
          if (String(chunk).includes('FeeDesk is running')) ready = true;
        });
        for (let i = 0; i < 150 && !ready && server.exitCode === null; i++) await pause(70);
        assert.ok(ready, 'Server did not start');
      }
      let cookie = '';
      async function call(path, method = 'GET', payload) {
        const r = await fetch(base + path, {
          method,
          headers: { cookie, 'Content-Type': 'application/json', 'X-FeeDesk': '1' },
          body: payload ? JSON.stringify(payload) : undefined,
        });
        if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
        return { status: r.status, body: await r.json() };
      }
      const day = today(),
        batchId = new ObjectId(),
        studentId = new ObjectId();
      await db.collection('batches').insertOne({
        _id: batchId,
        name: 'Morning',
        batchClass: '8',
        nameLower: 'morning',
        monthlyFeePaise: 250000,
      });
      await db.collection('students').insertOne({
        _id: studentId,
        name: 'Returning student',
        studentCode: 'ST-OLD',
        batchId,
        batch: 'Morning',
        monthlyFeePaise: 200000,
        joiningDate: day,
        archivedAt: null,
        rev: 1,
        rollNumber: 1,
        nextDue: monthBoundary(day, 1),
        waivers: [],
        transfers: [],
        requests: [],
        ledger: [
          {
            batchId,
            batch: 'Morning',
            start: day,
            end: monthBoundary(day, 1),
            amountPaise: 200000,
            batchFeePaise: 200000,
            paidPaise: 50000,
            waivedPaise: 0,
          },
        ],
        payments: [
          {
            id: randomUUID(),
            amountPaise: 50000,
            at: new Date(),
            date: day,
            method: 'Cash',
            note: 'Historical payment',
            splits: [{ start: day, amountPaise: 50000 }],
            corrections: [],
            refunds: [],
          },
        ],
      });
      await launch();
      assert.equal((await call('/data')).status, 401);
      assert.equal((await call('/settings', 'PUT', {})).status, 401);
      assert.equal((await call('/setup', 'POST', { username, password, token })).status, 200);
      const page = await fetch(base.slice(0, -4) + '/');
      assert.equal(page.status, 200);
      assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
      assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(
        (
          await fetch(base + '/settings', {
            method: 'PUT',
            headers: { cookie, 'Content-Type': 'application/json' },
            body: '{}',
          })
        ).status,
        403,
      );
      const saveSettings = (payload) => call('/settings', 'PUT', payload);
      assert.equal(
        (
          await fetch(base + '/settings', {
            method: 'PUT',
            headers: {
              cookie,
              'Content-Type': 'application/json',
              'X-FeeDesk': '1',
              'Sec-Fetch-Site': 'cross-site',
            },
            body: '{}',
          })
        ).status,
        403,
      );
      assert.equal(
        (await call('/login', 'POST', { username: { value: username }, password })).status,
        400,
      );
      assert.equal(
        (await call('/students', 'POST', { name: 'sample', guardian: { name: 'unknown' } })).status,
        400,
      );
      assert.equal((await call('/teachers', 'POST', { name: 'sample', permissions: [{}] })).status, 400);
      assert.equal((await fetch(base.slice(0, -4) + '/healthz')).status, 200);
      for (const malformed of [
        { siteName: { text: 'nested' } },
        { siteName: [] },
        { displayName: 123 },
        { logo: 'data:image/webp;base64,UklGRgAAAABXRUJQ' },
        { logo: 'photo.png' },
        { logoPixels: 'short' },
        { logoPixels: '!'.repeat(196608) },
        { logoPixels: null },
        { logo: '', logoPixels: 'a'.repeat(196608) },
      ])
        assert.equal((await saveSettings(malformed)).status, 400);
      assert.equal((await saveSettings({ logoPixels: 'A'.repeat(210000) })).status, 413);
      const settings = (
        await saveSettings({
          siteName: 'Arts & Maths',
          logoPixels: Buffer.alloc(192 * 192 * 4, 255).toString('base64'),
        })
      ).body.settings;
      assert.ok(settings.logo.startsWith('data:image/webp;base64,'));
      const metadata = await sharp(Buffer.from(settings.logo.split(',')[1], 'base64')).metadata();
      assert.equal(metadata.format, 'webp');
      assert.equal(metadata.width, 192);
      assert.equal(metadata.height, 192);
      assert.ok(!metadata.exif && !metadata.xmp && !metadata.icc);
      assert.equal((await saveSettings({ siteName: 'Renamed' })).body.settings.logo, settings.logo);
      assert.equal(
        (
          await call('/batches', 'POST', {
            name: 'Test',
            monthlyFee: '50',
            batchClass: '8',
            unexpected: true,
          })
        ).status,
        400,
      );
      assert.equal((await call('/data?filter=a&filter=b')).status, 400);
      const path = '/students/' + studentId;
      const initial = (await call('/data')).body;
      assert.equal(initial.students[0].monthlyFeePaise, 250000);
      assert.equal(initial.students[0].rollNumber, 1);
      assert.equal(initial.metrics.due, 150000);
      assert.equal(initial.metrics.owing, 1);
      assert.equal(initial.metrics.net, 50000);
      const info = (await call(path)).body;
      assert.equal(info.cycles[0].amountPaise, 200000);
      assert.equal(info.payments[0].note, 'Historical payment');
      const payload = {
        submissionId: randomUUID(),
        rev: info.rev,
        amount: '4000',
        method: 'Cash',
        starts: [day, monthBoundary(day, 1)],
        totalPaise: 400000,
      };
      const send = (data) => call(path + '/payments', 'POST', data);
      const requests = await Promise.all([send(payload), send(payload)]);
      assert.equal(requests.filter((x) => x.body.replayed).length, 1);
      assert(requests.every((r) => r.status === 200));
      assert.equal((await send({ ...payload, amount: '4100' })).status, 409);
      assert.equal((await send({ ...payload, submissionId: randomUUID() })).status, 409);
      const admission = {
        name: 'Sample',
        joiningDate: day,
        submissionId: randomUUID(),
        batchId: String(batchId),
        customFee: '1800.50',
      };
      const create = (body) => call('/students', 'POST', body);
      const attempts = await Promise.all([create(admission), create(admission)]);
      assert.equal(attempts[0].body.id, attempts[1].body.id);
      assert.equal((await create({ ...admission, name: 'Changed' })).status, 409);
      assert.equal(await db.collection('students').countDocuments(), 2);
      const target = '/students/' + attempts[0].body.id;
      const part = { rev: 0, amount: '1500', method: 'Cash', starts: [day], totalPaise: 180050 };
      const concurrent = await Promise.all(
        [1, 2].map(() => call(target + '/payments', 'POST', { ...part, submissionId: randomUUID() })),
      );
      assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
      await stop(server);
      await launch();
      assert.ok((await call('/data')).body.settings.logo.startsWith('data:image/webp;base64,'));
      assert.equal((await saveSettings({ logo: '' })).body.settings.logo, '');
      const report = (await call('/reports?from=' + day + '&to=' + day)).body;
      assert.equal(report.collected, 600000);
      assert.equal(report.due, 30050);
      assert.equal((await call('/fees?filter=Due')).body.total, report.due);
      assert.equal(report.discount, 69950);
      assert.equal((await call(path)).body.payments.length, 2);
      assert.equal((await call('/batches/' + batchId, 'DELETE')).status, 409);
      // Both groups are Class 8, with independent roll sequences.
      const other = (
        await call('/batches', 'POST', { name: 'Evening', batchClass: '8', monthlyFee: '2100' })
      ).body.id;
      const add = async (batch) =>
        (await create({ ...admission, batchId: batch, submissionId: randomUUID() })).body;
      const evening = await add(other);
      assert.equal(evening.rollNumber, 1);
      const before = (await call(target)).body;
      assert.equal(before.rollNumber, 2);
      const changeBatch = async (to, rev) =>
        call(target + '/transfer', 'POST', {
          batchId: to,
          rev,
          submissionId: randomUUID(),
          keepCustom: true,
        });
      assert.equal((await changeBatch(other, before.rev)).status, 200);
      const moved = (await call(target)).body;
      assert.equal(moved.rollNumber, 2);
      assert.equal(moved.transfers[0].fromRollNumber, 2);
      const automatic = {
        rev: moved.rev,
        mode: 'automatic',
        ratePaise: 180050,
        amount: '500',
        method: 'UPI',
        submissionId: randomUUID(),
      };
      assert.equal((await call(target + '/payments', 'POST', automatic)).status, 200);
      assert.equal((await call(target + '/payments', 'POST', automatic)).body.replayed, true);
      const getFees = async (batch, roll = '') =>
        (await call('/fees?filter=All&batchId=' + batch + '&rollNumber=' + roll)).body;
      const prior = await getFees(batchId, '02'),
        current = await getFees(other, '2');
      assert.equal(prior.count, 1);
      assert.equal(prior.paid, 180050);
      assert.equal(current.count, 1);
      assert.equal(current.paid, 19950);
      assert.equal((await getFees(other)).count, 2);
      assert.equal((await getFees(other, 1)).rows[0].studentId, evening.id);
      const blocked = await call('/students/' + evening.id + '/archive', 'POST', {
        rev: 0,
        submissionId: randomUUID(),
      });
      assert.equal(blocked.status, 200);
      await stop(server);
      await launch();
      assert.equal((await add(String(batchId))).rollNumber, 3);
      assert.equal((await add(other)).rollNumber, 3);
      assert.equal((await changeBatch(String(batchId), (await call(target)).body.rev)).status, 200);
      assert.equal((await call(target)).body.rollNumber, 2);
      const more = await Promise.all([add(other), add(other)]);
      assert.deepEqual(more.map((x) => x.rollNumber).sort(), [4, 5]);

      // An upgrade numbers existing records by joining date, not alphabetically
      // or by insertion order, without changing the financial revision.
      const original = await db.collection('students').findOne({ _id: studentId });
      const legacyGroup = (
        await call('/batches', 'POST', { name: 'Weekend', batchClass: '8', monthlyFee: '2000' })
      ).body.id;
      const weekend = new ObjectId(legacyGroup);
      const previous = new Date(day + 'T00:00:00Z');
      previous.setUTCDate(previous.getUTCDate() - 1);
      const backdated = previous.toISOString().slice(0, 10);
      await db.collection('students').insertMany(
        [day, backdated].map((joiningDate, i) => ({
          _id: new ObjectId(),
          studentCode: 'ST-TEST-' + i,
          batchId: weekend,
          batch: 'Weekend',
          name: i ? 'Zara' : 'Alice',
          joiningDate,
          monthlyFeePaise: 200000,
          archivedAt: null,
          rev: 4,
          ledger: [],
          payments: [],
          waivers: [],
          requests: [],
          transfers: [],
          nextDue: joiningDate,
        })),
      );
      await stop(server);
      await launch();
      const upgraded = (await call('/data')).body.students;
      assert.equal(upgraded.find((s) => s.studentCode === 'ST-TEST-1').rollNumber, 1);
      assert.equal(upgraded.find((s) => s.studentCode === 'ST-TEST-0').rollNumber, 2);
      assert.equal(upgraded.find((s) => s.studentCode === 'ST-OLD').rev, original.rev);
      const adminCookie = cookie;
      const teacher = { name: 'Test Teacher', username: 'Tutor', password: 'abcde' };
      assert.equal((await call('/teachers', 'POST', { ...teacher, username })).status, 409);
      const created = await call('/teachers', 'POST', teacher);
      assert.equal(created.status, 201);
      const teacherPath = '/teachers/' + created.body.id;
      assert.equal((await call('/teachers', 'POST', { ...teacher, username: 'TUTOR' })).status, 409);
      assert.ok(!JSON.stringify((await call('/data')).body.teachers).includes('passwordHash'));
      assert.equal(
        (await call('/login', 'POST', { username: teacher.username, password: teacher.password }))
          .status,
        200,
      );
      const teacherCookie = cookie;
      const restricted = (await call('/data')).body;
      assert.equal(restricted.metrics, undefined);
      assert.equal(restricted.students.length, 0);
      assert.equal((await call('/students', 'POST', {})).status, 403);
      assert.equal((await call('/reports')).status, 403);
      cookie = adminCookie;
      const grant = async (permissions) =>
        assert.equal(
          (await call(teacherPath, 'PATCH', { ...teacher, password: '', permissions })).status,
          200,
        );
      await grant(['students']);
      cookie = teacherCookie;
      assert.equal((await call(target + '?tab=overview')).body.due, undefined);
      assert.equal((await call(target + '?tab=payments')).status, 403);
      assert.equal(
  (await call(target + '/login')).status,
  403
);

assert.equal(
  (
    await call(target + '/login', 'PATCH', {
      action: 'reset'
    })
  ).status,
  403
);
      cookie = adminCookie;
      await grant(['payments']);
      cookie = teacherCookie;
      assert.ok((await call('/data')).body.students.length);
      assert.equal((await call('/fees')).status, 403);
      cookie = adminCookie;
      await grant(Object.keys((await call('/data')).body.permissions));
      cookie = teacherCookie;
      assert.ok((await call('/data')).body.metrics);
      const activity = '/reports/activity?from=' + day + '&to=' + day;
      assert.equal((await call(activity)).status, 403);
   const loginInfo = await call(target + '/login');

assert.equal(loginInfo.status, 200);

assert.equal(
  (
    await call(target + '/login', 'PATCH', {
      action: 'signout',
      revision: loginInfo.body.revision
    })
  ).status,
  200
);
      assert.equal(
        (
          await call('/students', 'POST', {
            ...admission,
            submissionId: randomUUID(),
            password: 'teacher-choice',
          })
        ).status,
        403,
      );
      const ledger = '/students/' + more[0].id;
      async function record(kind, fields) {
        const result = await call(ledger + '/' + kind, 'POST', {
          rev: (await call(ledger)).body.rev,
          submissionId: randomUUID(),
          ...fields,
        });
        assert.equal(result.status, 200, result.body.error);
      }
      assert.equal(
        (
          await call(ledger + '/payments', 'POST', {
            ...part,
            submissionId: randomUUID(),
            actor: { id: 'admin' },
          })
        ).status,
        400,
      );
      await record('payments', { ...part, amount: '100' });
      const hidden = (await call(ledger)).body.payments[0];
      assert.equal(hidden.actor, undefined);
      await record('waive', { amount: '20', start: day });
      await record('refund', { amount: '10', method: 'Cash', paymentId: hidden.id });
      cookie = adminCookie;
      await record('correct', { amount: '90', method: 'UPI', paymentId: hidden.id });
      const log = (await call(activity + '&staff=' + created.body.id)).body;
      assert.equal(log.count, 3);
      assert.equal(log.rows.find((r) => r.action === 'collect').amountPaise, 10000);
      assert.equal(log.rows.find((r) => r.action === 'waive').actor.username, 'tutor');
      assert.equal((await call(activity + '&kind=refund')).body.rows[0].actor.name, teacher.name);
      assert.equal((await call(activity + '&staff=unknown')).body.count, 1);
      const originalPayment = (await call(ledger)).body.payments[0];
      assert.equal(originalPayment.actor.id, created.body.id);
      assert.equal(originalPayment.corrections[0].actor.id, 'admin');
      assert.ok((await call('/data')).body.recent.some((entry) => entry.actor?.id === created.body.id));
      cookie = teacherCookie;
      assert.ok((await call('/data')).body.recent.every((entry) => !Object.hasOwn(entry, 'actor')));
      assert.ok(!JSON.stringify((await call(ledger)).body).includes('"actor"'));
      assert.equal((await call('/settings', 'PUT', {})).status, 403);
      assert.equal((await call(teacherPath, 'PATCH', teacher)).status, 403);
      assert.equal(
        (await call('/teachers', 'POST', { ...teacher, username: 'someone', permissions: ['payments'] }))
          .status,
        403,
      );
      assert.equal(
        (
          await call('/password', 'POST', {
            currentPassword: 'abcde',
            password: 'abcdef',
            accountId: 'admin',
          })
        ).status,
        400,
      );
      assert.equal(
        (await call('/password', 'POST', { currentPassword: 'abcde', password: 'abcdef' })).status,
        200,
      );
      cookie = teacherCookie;
      assert.equal((await call('/data')).status, 401);
      assert.equal(
        (await call('/login', 'POST', { username: 'tutor', password: 'abcdef' })).status,
        200,
      );
      await call('/logout', 'POST', {});
      assert.equal((await call('/data')).status, 401);
      assert.equal((await call('/login', 'POST', { username, password })).status, 200);
      assert.equal((await call(teacherPath, 'DELETE')).status, 200);
      const preserved = (await call(activity + '&staff=' + created.body.id)).body;
      assert.equal(preserved.count, 3);
      assert.ok(preserved.rows.every((row) => row.actor.name === teacher.name));

      await t.test('student profiles, permissions, password changes and revocation', async () => {
        const staff = cookie;
        const student = (await create({ ...admission, submissionId: randomUUID() })).body;
        const url = '/students/' + student.id;
        const account = url + '/login';
        const profile = (await call(url + '?tab=overview')).body;
        assert.equal(profile.due, 180050);
        assert.equal(profile.paid, 0);
        assert.equal(profile.payments, undefined);
        assert.equal((await call(url + '?tab=fees')).body.cycles.length, 1);
        assert.equal((await call(url + '?tab=activity')).body.events[0].kind, 'Joined');
        const code = profile.studentCode;
        assert.equal((await call('/teachers', 'POST', { ...teacher, username: code })).status, 400);
        const login = (password = code) =>
          call('/login', 'POST', { username: code.toLowerCase(), password, studentLogin: 'yes' });
        const manage = async (action, password) => {
          const { revision } = (await call(account)).body;
          return call(account, 'PATCH', { revision, action, password });
        };
        assert.equal((await login()).body.role, 'student');
        const first = cookie;
        assert.equal((await call('/data')).status, 403);
        assert.equal((await call('/exams/questions')).status, 403);
        assert.equal((await call(account)).status, 403);
        assert.equal((await call('/student/profile')).body.joiningDate, day);
        assert.equal((await login()).status, 200);
        const secret = randomUUID();
        assert.equal(
          (await call('/student/password', 'POST', { currentPassword: code, password: secret })).status,
          200,
        );
        const changed = cookie;
        cookie = first;
        assert.equal((await call('/auth')).body.authenticated, false);
        assert.equal((await login()).status, 401);
        cookie = staff;
        const originalRevision = (await call(account)).body.revision;
        assert.equal((await manage('signout')).status, 200);
        assert.equal(
          (await call(account, 'PATCH', { action: 'reset', revision: originalRevision })).status,
          409,
        );
        cookie = changed;
        assert.equal((await call('/auth')).body.authenticated, false);
        assert.equal((await login(secret)).status, 200);
        const active = cookie;
        cookie = staff;
        assert.equal((await manage('disable')).status, 200);
        assert.equal((await manage('reset')).status, 200);
        assert.equal((await call(account)).body.enabled, false);
        assert.equal((await login()).status, 401);
        cookie = staff;
        assert.equal((await manage('enable')).status, 200);
        cookie = active;
        assert.equal((await call('/auth')).body.authenticated, false);
        assert.equal((await login()).status, 200);
        cookie = staff;
        assert.equal((await manage('custom', secret)).status, 200);
        assert.deepEqual((await call(url + '?tab=overview')).body, profile);
        assert.equal((await login(secret)).status, 200);
        const last = cookie;
        cookie = staff;
        assert.equal(
          (await call(url + '/archive', 'POST', { rev: profile.rev, submissionId: randomUUID() }))
            .status,
          200,
        );
        assert.equal((await call(account)).status, 409);
        cookie = last;
        assert.equal((await call('/auth')).body.authenticated, false);
        assert.equal((await login(secret)).status, 401);
        cookie = staff;
      });
      let fixtures;
      await t.test('question bank scopes, answer privacy, review and version history', async () => {
        const staff = cookie;
        const { exerciseBank } = await import('./helpers/question-bank.js');
        fixtures = await exerciseBank(call, () => { cookie = staff; });
      });
      let paperFixtures;
      await t.test('exam schedules, teacher scope, live attempts, deadlines and cancellation', async () => {
        const staff = cookie;
        const { exercisePapers } = await import('./helpers/papers.js');
        paperFixtures=await exercisePapers(fixtures, db, day, () => { cookie = staff; });
      });
      await t.test('scoring, analytics, controlled release and private result history', async () => {
        const staff = cookie;
        const { exerciseResults } = await import('./helpers/results.js');
        await exerciseResults(paperFixtures, db, () => { cookie = staff; });
      });
      await t.test('individual deadlines, entry cutoffs, network credit and release gating', async () => {
        const staff = cookie;
        const { exerciseTiming } = await import('./helpers/timing.js');
        await exerciseTiming(paperFixtures, db, () => { cookie = staff; });
      });
    } finally {
      await stop(server);
      if (verified && proc.exitCode === null) {
        await client
          .db('admin')
          .command({ shutdown: 1, force: true, timeoutSecs: 2 }, { timeoutMS: 3000 })
          .catch(() => {});
      }
      await client.close();
      if (verified) for (let i = 0; i < 30 && proc.exitCode === null; i++) await pause(100);
      await stop(proc);
      if (dirname(dir) === tmp && realpathSync(dir) === dir)
        rmSync(dir, { recursive: true, maxRetries: 3 });
    }
  },
);
