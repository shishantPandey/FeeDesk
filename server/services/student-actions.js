import { hash } from '../auth/passwords.js';
import { lookup } from '../db/records.js';
import { check } from '../validation/fields.js';

export function submission(body) {
  check(
    typeof body.submissionId === 'string' &&
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(body.submissionId),
    'Reopen the form and submit again.',
  );
  return body.submissionId;
}

export const conflict =
  'This submission was already saved with different details. Refresh before making another entry.';
const stale = 'This student has changed. Reopen their details to continue.';

// A student change and its retry key are persisted together, including the
// actor recorded for financial actions. All student mutations share this path.
export function createStudentAction(route, { students }, { rememberRoll }) {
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

  return studentAction;
}
