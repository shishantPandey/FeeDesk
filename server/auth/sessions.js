import { production } from '../config.js';
import { hash } from './passwords.js';
import { effectivePermissions } from './permissions.js';
import { randomBytes } from 'node:crypto';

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

export function createSessions({ sessions, admin, teachers, students, studentAccounts }) {
  async function createSession(res, account, role = account._id === 'admin' ? 'admin' : 'teacher') {
    const token = randomBytes(32).toString('hex');
    await sessions.insertOne({
      accountId: account._id,
      role: role,
      version: account.version,
      _id: hash('account:' + token),
      expiresAt: new Date(Date.now() + cookieOpts.maxAge),
    });
    res.cookie('feedesk_session', token, cookieOpts);
  }

  async function sessionFor(req) {
    const token = getCookie(req);

    if (!/^[a-f0-9]{64}$/.test(token)) {
      return null;
    }

    const session = await sessions.findOne({
      _id: hash('account:' + token),
      expiresAt: { $gt: new Date() },
    });

    if (!session?.accountId) {
      return null;
    }

    // Support older administrator and teacher sessions.
    const role = session.role ?? (session.accountId === 'admin' ? 'admin' : 'teacher');

    if (!['admin', 'teacher', 'student'].includes(role)) {
      return null;
    }

    const isAdmin = role === 'admin';
    const isStudent = role === 'student';

    if (isAdmin !== (session.accountId === 'admin')) {
      return null;
    }

    // Student session
    if (isStudent) {
      const [account, student] = await Promise.all([
        studentAccounts.findOne(
          { _id: session.accountId, enabled: true },
          { projection: { version: 1, mustChangePassword: 1 } },
        ),

        students.findOne(
          {
            _id: session.accountId,
            archivedAt: null,
          },
          {
            projection: {
              name: 1,
              studentCode: 1,
              joiningDate: 1,
              batchId: 1,
              rollNumber: 1,
            },
          },
        ),
      ]);

      if (!account || !student) {
        return null;
      }

      if (!account.version || account.version !== session.version) {
        return null;
      }

      return {
        account,
        student,
        isAdmin: false,
        isStudent: true,

        can: () => false,

        user: {
          role: 'student',
          name: student.name,
          username: student.studentCode,
          rollNumber: student.rollNumber,
          batchId: student.batchId,
          permissions: [],
        },
      };
    }

    // Administrator and teacher sessions
    const account = await (isAdmin ? admin : teachers).findOne(
      { _id: session.accountId },
      { projection: { 'settings.logo': 0 } },
    );

    if (
      !account ||
      account.enabled === false ||
      (session.version ?? null) !== (account.version ?? null)
    ) {
      return null;
    }

    const rights = effectivePermissions(account);

    return {
      account,
      isAdmin,
      isStudent: false,

      can: (k) => isAdmin || rights.has(k),

      user: {
        role,
        name: account.name,
        username: account.username,
        permissions: [...rights],
      },
    };
  }

  async function endSession(req, res) {
    const token = getCookie(req);
    if (token) await sessions.deleteOne({ _id: hash('account:' + token) });
    res.clearCookie('feedesk_session', {
      httpOnly: true,
      secure: production,
      sameSite: 'strict',
      path: '/',
    });
  }

  return { createSession, sessionFor, endSession };
}
