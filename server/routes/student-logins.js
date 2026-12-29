import { randomBytes } from 'node:crypto';
import { hash, credentials } from '../auth/passwords.js';
import { passwordPolicy } from '../config.js';
import { objectId } from '../db/records.js';
import { check } from '../validation/fields.js';


export function registerStudentLogins(route, { students, studentAccounts, sessions }) {
  async function readAccount(id) {
    const _id = objectId(id);
    const [student, account] = await Promise.all([
      students.findOne({ _id }, { projection: { studentCode: 1, archivedAt: 1 } }),
      studentAccounts.findOne({ _id }, { projection: { enabled: 1, version: 1 } }),
    ]);
    check(student, 'Student not found.', 404);
    check(!student.archivedAt, 'Archived students cannot sign in.', 409);
    return { student, account, revision: account ? hash(account.version) : 'missing' };
  }

  route('get', '/students/:id/login', async (req, res) => {
    const { account, revision } = await readAccount(req.params.id);
    res.json({ enabled: account?.enabled ?? null, revision });
  });

  route('patch', '/students/:id/login', async (req, res) => {
    const { student, account, revision } = await readAccount(req.params.id);
    const { action, password } = req.body;
    const stale = 'Login changed. Reopen Manage login and try again.';
    check(req.body.revision === revision, stale, 409);
    check(
      ['enable', 'disable', 'signout', 'reset', 'custom'].includes(action),
      'Choose a login action.',
    );
    const reset = action === 'reset' || action === 'custom';
    check(account || reset, 'Create a password first.');
    check(action === 'custom' || password === undefined, 'Unexpected password.');
    if (action === 'disable' || action === 'enable')
      check(account.enabled === (action === 'disable'), stale, 409);

    // Every change rotates the session version, including re-enabling an account.
    const changes = reset
      ? {
          ...(await credentials(
            action === 'reset' ? student.studentCode : password,
            passwordPolicy.student,
          )),
          mustChangePassword: false,
        }
      : { version: randomBytes(16).toString('hex') };
    if (action === 'enable' || action === 'disable') changes.enabled = action === 'enable';
    const _id = student._id;
    if (!account) {
      await studentAccounts.insertOne({ _id, ...changes, enabled: true, createdAt: new Date() });
    } else {
      const result = await studentAccounts.updateOne(
        { _id, version: account.version },
        { $set: changes },
      );
      check(result.matchedCount, stale, 409);
      await sessions.deleteMany({ accountId: _id, role: 'student', version: account.version });
    }
    res.json({ ok: true });
  });
}
