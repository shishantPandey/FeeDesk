import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';

export async function exerciseTiming({ request, windowDraft, login, additional, student }, db, admin) {
  const late = await student(windowDraft.batchIds[0]);
  const { id } = await request('/exams/papers', 'POST', windowDraft, 201);
  const paperId = new ObjectId(id);
  const papers = db.collection('exam_papers'),
    attempts = db.collection('exam_attempts');
  const staff = '/exams/papers/' + id;
  const mine = '/exams/mine/' + id;
  const lastStartAt = new Date(Date.now() + 3600000 * 3).toISOString();
  await request(staff + '/control', 'POST', { action: 'start', rev: 1, lastStartAt });
  const client = randomUUID();
  await login();
  const first = await request(mine + '/enter', 'POST', { client });
  assert.ok(Math.abs(Date.parse(first.endAt) - first.now - 3600000) < 5000);
  const key = { paperId, token: first.token };
  const shifted = new Date(Date.now() - 30000);
  await attempts.updateOne(key, {
    $set: { lastSeen: shifted, startedAt: new Date(Date.now() - 60000) },
  });
  const sync = { token: first.token, seq: 1, focused: true, deadline: '2099-11-11', pauseMs: 88888888 };
  const saved = await request(mine + '/sync', 'POST', sync);
  assert.equal(saved.pauseCount, 1);
  assert.equal(Date.parse(saved.endAt) - Date.parse(first.endAt), saved.pauseMs);
  assert.equal(saved.pauseMs, Date.parse(saved.lastSeen) - shifted - 15000);
  const retry = await request(mine + '/sync', 'POST', sync);
  assert.equal(retry.endAt, saved.endAt);
  await attempts.updateOne(key, {
    $set: { deadline: new Date(Date.now() - 100), lastSeen: new Date() },
  });
  await request(mine + '/sync', 'POST', { ...sync, seq: 2 }, 410);
  await request(mine + '/enter', 'POST', { client }, 410);
  await request(mine + '/image/0/prompt', 'GET', undefined, 410);
  assert.equal((await request('/exams/mine')).papers.find((p) => p._id === id).status, 'Auto-submitted');
  admin();
  await request(staff + '/results', 'POST', {}, 409);
  await additional();
  const second = await request(mine + '/enter', 'POST', { client });
  assert.ok(Date.parse(second.endAt) > Date.parse(first.endAt));
  await papers.updateOne({ _id: paperId }, { $set: { lastStartAt: new Date(Date.now() - 1) } });
  const resumed = await request(mine + '/enter', 'POST', { client, focused: true });
  assert.equal(resumed.endAt, second.endAt);
  await late();
  await request(mine + '/enter', 'POST', { client: randomUUID() }, 410);
  assert.equal((await request('/exams/mine')).papers.find((p) => p._id === id).status, 'Entry closed');
  admin();
  await request(staff + '/results/release', 'POST', { rev: 2, release: 'scores' }, 409);
  await additional();
  await request(mine + '/sync', 'POST', { token: resumed.token, seq: 1, submit: true });
  admin();
  const report = await request(staff + '/results', 'POST', {});
  assert.equal(report.ranking.length, 2);
  assert.equal(report.ranking.filter((a) => a.status === 'Auto-submitted').length, 1);
}
