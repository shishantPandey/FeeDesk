import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';

export async function exerciseResults(
  { first, multi, third, login, other, teacher, extra, batchId, request },
  db,
  admin,
) {
  const path = (id) => '/exams/papers/' + id + '/results';
  const mine = '/exams/results',
    card = mine + '/' + multi;
  const release = (mode, rev, status = 200) =>
    request(path(multi) + '/release', 'POST', { release: mode, rev }, status);
  await request(path(first), 'POST', {}, 409);
  await request(path(third), 'POST', {}, 409);
  await request('/login', 'POST', teacher);
  await request(path(multi), 'POST', {}, 403);
  admin();
  await db
    .collection('exam_papers')
    .updateOne({ _id: new ObjectId(first) }, { $set: { endAt: new Date(Date.now() - 100) } });
  const original = await request(path(first), 'POST', {});
  assert.equal(original.ranking[0].score, -1);
  const stats = await request(path(multi), 'POST', {});
  assert.equal(stats.ranking.length, 2);
  const row = stats.ranking[0];
  assert.equal(row.status, 'Auto-submitted');
  assert.equal(row.score, 3);
  assert.equal(row.correct, 1);
  assert.equal(row.wrong, 1);
  assert.equal(row.overallRank, 1);
  assert.equal(stats.stats.subjects[0].score, 1.5);
  assert.equal(row.overallAverage, 1.5);
  assert.equal(row.batchAverage, 3);
  assert.equal(stats.ranking[1].overallRank, 2);
  assert.equal(stats.ranking[1].batchRank, 1);
  assert.equal(stats.ranking[1].blank, 2);
  assert.equal(stats.stats.questions[0].wrong, 1);
  assert.equal((await request(path(multi), 'POST', { batchId })).ranking.length, 1);
  assert.equal((await request(path(multi), 'POST', { batchId: extra })).ranking.length, 1);
  const history = mine + '/student/' + row.studentId;
  assert.equal((await request(history)).rows.length, 1);
  assert.equal((await request(path(multi) + '/student/' + row.studentId)).result.score, 3);
  await other();
  assert.equal((await request(mine)).rows.length, 0);
  await request(card, 'GET', undefined, 404);
  await request(path(multi), 'POST', {}, 403);
  await request(history, 'GET', undefined, 403);
  admin();
  const publisher = { username: 'scoresonly', password: 'testing' };
  await request(
    '/teachers',
    'POST',
    {
      ...publisher,
      name: 'Exam publisher',
      permissions: ['publishResults'],
      examSubjects: ['*'],
      examBatches: ['*'],
    },
    201,
  );
  await request('/login', 'POST', publisher);
  await request(history, 'GET', undefined, 403);
  const correct = (changes, status = 200) =>
    request(path(multi) + '/correct', 'POST', { index: 0, answer: '1', ...changes }, status);
  await correct({ rev: stats.rev }, 403);
  assert.equal((await request(path(multi), 'POST', {})).corrections, undefined);
  await release('review', stats.rev, 403);
  await release('scores', stats.rev);
  await other();
  assert.equal((await request(mine)).rows.length, 1);
  assert.equal((await request('/exams/mine')).papers.find((p) => p._id === multi).hasResult, true);
  const report = await request(card);
  assert.equal(report.result.verdicts, undefined);
  assert.equal(report.result.score, 3);
  assert.equal(report.chapters[0].correct, 1);
  await request(card + '/review', 'GET', undefined, 403);
  await request(card + '/images/0/solution', 'GET', undefined, 403);
  admin();
  await release('review', stats.rev, 409);
  await release('review', stats.rev + 1);
  await login();
  await request(card + '/review', 'GET', undefined, 404);
  await request(card + '/images/0/solution', 'GET', undefined, 404);
  await other();
  const { questions } = await request(card + '/review');
  assert.equal(questions.find((q) => q.type === 'Integer').verdict, 'C');
  assert.equal(questions.find((q) => q.type === 'MCQ').answer, '3');
  assert.equal(questions.find((q) => q.type === 'MCQ').solution, 'Four');
  await request(card + '/images/0/bogus', 'GET', undefined, 404);
  admin();
  await correct({ rev: stats.rev + 2 }, 409);
  await release('hidden', stats.rev + 2);
  await other();
  assert.equal((await request(mine)).rows.length, 0);
  assert.equal((await request('/exams/mine')).papers.find((p) => p._id === multi).hasResult, false);
  await request(card + '/review', 'GET', undefined, 404);
  admin();
  const rev = stats.rev + 3;
  await correct({ rev: rev - 1 }, 409);
  await correct({ rev, answer: '4' }, 400);
  await correct({ rev, index: 1, answer: '-8', solution: 'New value' });
  const revised = await request(path(multi), 'POST', {});
  assert.equal(revised.ranking[0].score, 0);
  assert.equal(revised.ranking[1].score, -2);
  assert.equal(revised.corrections.log.length, 1);
  await correct({ rev }, 409);
  await correct({ rev: rev + 1, solution: 'Updated explanation' });
  const recalculated = await request(path(multi), 'POST', {});
  assert.equal(recalculated.ranking[0].score, 3);
  assert.equal(recalculated.ranking[0].correct, 1);
  await release('review', rev + 2);
  await other();
  const updated = (await request(card + '/review')).questions.find((q) => q.type === 'MCQ');
  assert.equal(updated.corrected, true);
  assert.equal(updated.answer, '1');
  assert.equal(updated.solution, 'Updated explanation');
  assert.equal(updated.verdict, 'C');
  assert.equal(updated.slots.includes('solution'), false);
  await request(card + '/images/0/solution', 'GET', undefined, 404);
  admin();
  await release('hidden', rev + 3);
  await correct({ rev: rev + 4, restore: true });
  await correct({ rev: rev + 5, index: 1, restore: true });
  const restored = await request(path(multi), 'POST', {});
  assert.deepEqual(restored.ranking, stats.ranking);
  assert.equal(restored.corrections.keys[0].answer, '3');
  assert.equal(restored.corrections.log.length, 4);
}
