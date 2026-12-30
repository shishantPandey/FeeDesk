import { items } from './papers.js';
import { check } from '../validation/fields.js';
import { text } from './questions.js';
import { gradingKey } from './scoring.js';

export const canCorrect = (auth) => auth.can('regradePaper') && auth.can('viewAnswerKeys');

export function registerCorrections(route, path, { papers, versions }, closed, prepare) {
  route('post', path + '/correct', 'regradePaper', async (req, res) => {
    check(canCorrect(req.auth), 'Answer-key permission required.', 403);
    const p = await closed(req, true);
    check(
      !p.release || p.release === 'hidden',
      'Hide published results before correcting the key.',
      409,
    );
    const { rev, index, answer, restore } = req.body;
    check(rev === p.rev, 'Paper changed. Refresh before correcting.', 409);
    check(Number.isInteger(index) && index >= 0 && index < p.count, 'Select a question.');
    const q = items(p)[index];
    const version = await versions.findOne(
      { _id: q.versionId },
      { projection: { 'content.answer': 1 } },
    );
    check(version, 'Original question unavailable.', 409);
    const original = version.content.answer;
    const corrections = { ...p.corrections };
    const before = corrections[q.id]?.answer ?? original;
    let next = original;
    if (restore === true) {
      check(corrections[q.id], 'This question already uses the original key.');
      delete corrections[q.id];
    } else {
      check(
        typeof answer === 'string' && (q.type === 'MCQ' ? /^[0-3]$/ : /^-?\d{1,12}$/).test(answer),
        'Enter a valid answer.',
      );
      next = q.type === 'MCQ' ? answer : String(Number(answer));
      check(next !== before, 'Choose a different answer.');
      if (next === original) delete corrections[q.id];
      else corrections[q.id] = { answer: next, solution: text(req.body.solution ?? '', 1500, false) };
    }
    const at = new Date(),
      by = req.auth.isAdmin
        ? req.auth.account.settings?.displayName || 'Administrator'
        : req.auth.account.name;
    const event = {
      action: 'Changed answer key for Q' + (index + 1) + ' · ' + q.code,
      at,
      by,
      actorId: String(req.auth.account._id),
    };
    // Commit the key revision first. Incomplete calculations can be safely retried on the next request.
    const updated = await papers.findOneAndUpdate(
      { _id: p._id, rev },
      {
        $set: { corrections, updatedAt: at },
        $inc: { keyRevision: 1, rev: 1 },
        $push: { events: event, keyChanges: { ...event, index, before, after: next } },
      },
      { returnDocument: 'after' },
    );
    check(updated, 'Paper changed. Refresh before correcting.', 409);
    await prepare(updated, await gradingKey(updated, versions));
    res.json({ ok: true, rev: updated.rev });
  });
}
