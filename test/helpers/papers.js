import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';

export async function exercisePapers(
  { request, batchId, subjectId, id, shared, draft },
  db,
  day,
  admin,
) {
  const base = '/exams/papers',
    mine = '/exams/mine',
    bank = '/exams/questions/';
  const extra = (
    await request('/batches', 'POST', { batchClass: '12', monthlyFee: '500', name: 'Afternoon' }, 201)
  ).id;
  const student = async (batchId) => {
    const { id } = await request(
      '/students',
      'POST',
      { name: 'Test candidate', batchId, joiningDate: day, submissionId: randomUUID() },
      201,
    );
    const code = (await request('/students/' + id + '?tab=overview')).studentCode;
    return () => request('/login', 'POST', { username: code, password: code, studentLogin: 'yes' });
  };
  const login = await student(batchId),
    other = await student(extra);
  const teacher = { username: 'examstaff', password: 'testing' };
  await request(
    '/teachers',
    'POST',
    {
      ...teacher,
      name: 'Paper setter',
      permissions: ['buildPaper'],
      examSubjects: [subjectId],
      examBatches: [batchId],
    },
    201,
  );
  const item = { id, version: 1 };
  const section = { name: 'Mechanics', items: [item], marks: 4, penalty: 1 };
  const paper = {
    title: 'Exam',
    duration: 20,
    batchIds: [batchId],
    sections: [section],
    fullscreen: true,
    shuffle: true,
  };
  const create = async (body = paper) => (await request(base, 'POST', body, 201)).id;
  await request(base, 'POST', paper, 400);
  const number = (
    await request(
      '/exams/questions',
      'POST',
      { ...draft, type: 'Integer', options: [], answer: '-7', batchId: '' },
      201,
    )
  ).id;
  for (const q of [id, shared, number]) {
    await request(bank + q + '/status', 'POST', { action: 'submit', rev: 1 });
    await request(bank + q + '/status', 'POST', { action: 'approve', rev: 2 });
  }
  await request(base, 'POST', { ...paper, sections: [{ ...section, items: [item, item] }] }, 400);
  await request(base, 'POST', { ...paper, batchIds: [extra, batchId] }, 400);
  const group = { subjectIds: [subjectId], type: 'MCQ', count: 4 };
  const select = (groups, exclude = [], batchIds = [batchId], status = 200) =>
    request('/exams/selection', 'POST', { groups, exclude, batchIds }, status);
  const picked = await select([group, group]);
  assert.equal(picked.selections[0].length, 2);
  assert.deepEqual(picked.selections[1], []);
  assert.equal((await select([group], [id])).selections[0][0].id, shared);
  assert.equal((await select([group], [], [batchId, extra])).selections[0].length, 1);
  await request(
    base,
    'POST',
    { ...paper, sections: [{ ...section, target: 2, subjectIds: [subjectId], questionType: 'MCQ' }] },
    400,
  );
  await request(
    base,
    'POST',
    {
      ...paper,
      sections: [{ ...section, target: 1, subjectIds: [subjectId], questionType: 'Integer' }],
    },
    400,
  );
  const multi = await create({
    ...paper,
    batchIds: [extra, batchId],
    sections: [
      {
        ...section,
        items: [
          { id: shared, version: 1 },
          { id: number, version: 1 },
        ],
      },
    ],
  });
  await request('/login', 'POST', teacher);
  assert.deepEqual((await request(base)).papers, []);
  await request(base + '/' + multi, 'GET', undefined, 404);
  assert.equal((await select([group])).selections[0].length, 1);
  await select([group], [], [extra], 403);
  await select([{ ...group, subjectIds: [String(new ObjectId())] }], [], [batchId], 403);
  const first = await create();
  assert.equal((await request(base)).papers.length, 1);
  const control = (id, action, rev, status = 200, startAt, lastStartAt) =>
    request(base + '/' + id + '/control', 'POST', { rev, action, startAt, lastStartAt }, status);
  await request(base + '/' + first + '/recover', 'POST', {}, 403);
  await control(first, 'start', 1, 403);
  admin();
  await request(mine, 'GET', undefined, 403);
  const future = new Date(Date.now() + 600000).toISOString();
  await control(first, 'schedule', 1, 400, new Date(0).toISOString());
  await control(first, 'schedule', 1, 400, future);
  await control(first, 'schedule', 1, 400, future, new Date(Date.now() + 300000).toISOString());
  const lastStartAt = new Date(Date.parse(future) + 10800000).toISOString();
  await control(first, 'schedule', 1, 200, future, lastStartAt);
  assert.equal((await request(base + '/' + first)).lastStartAt, lastStartAt);
  const path = mine + '/' + first,
    client = randomUUID();
  const enter = (url = path, status = 200, device = client) =>
    request(url + '/enter', 'POST', { client: device }, status);
  await other();
  assert.equal((await request(mine)).papers.length, 0);
  await enter(path, 404);
  await login();
  await enter(path, 410);
  assert.equal((await request(mine)).papers[0].status, 'Scheduled');
  admin();
  await control(first, 'unschedule', 2);
  await request(base + '/' + first, 'PUT', { ...paper, rev: 3 });
  await control(first, 'start', 3, 409);
  await control(first, 'start', 4);
  await request(base + '/' + first, 'PUT', { ...paper, rev: 5 }, 409);
  await request(bank + id, 'PUT', { ...draft, rev: 3, prompt: 'A later revision' });
  await login();
  await request(base, 'GET', undefined, 403);
  const attempt = await enter();
  assert.ok(Math.abs(Date.parse(attempt.endAt) - attempt.now - 20 * 60000) < 5000);
  const q = attempt.sections[0].items[0];
  assert.equal(q.prompt, draft.prompt);
  assert.deepEqual(q.slots, ['prompt']);
  assert.deepEqual(Object.keys(q).sort(), ['options', 'prompt', 'slots', 'type']);
  await request(path + '/image/0/solution', 'GET', undefined, 404);
  await enter(path, 409, randomUUID());
  const sync = (url, token, seq, answer, submit = false, status = 200) =>
    request(
      url + '/sync',
      'POST',
      { token, seq, responses: [{ answer, marked: true }], submit, events: ['Tab hidden'] },
      status,
    );
  await sync(path, attempt.token, 1, 'x', false, 400);
  await sync(path, attempt.token, 1, '0');
  await sync(path, attempt.token, 1, '0');
  const timing = { token: attempt.token, seq: 2, position: 0, timeSpent: [12] };
  await request(path + '/sync', 'POST', { ...timing, position: 3 }, 400);
  await request(path + '/sync', 'POST', { ...timing, timeSpent: [60000] }, 400);
  await request(path + '/sync', 'POST', timing);
  admin();
  const monitorPath = base + '/' + first + '/monitor';
  const liveRow = (await request(monitorPath)).rows[0];
  assert.equal(liveRow.token, undefined);
  assert.equal(liveRow.position, 0);
  const unlock = (lastSeen, status) =>
    request(base + '/' + first + '/recover', 'POST', { attemptId: liveRow._id, lastSeen }, status);
  await unlock(new Date(0).toISOString(), 409);
  await unlock(liveRow.lastSeen, 200);
  await unlock(liveRow.lastSeen, 409);
  assert.equal((await request(monitorPath)).rows[0].released, true);
  await login();
  await sync(path, attempt.token, 3, '1', false, 409);
  const resumed = await enter(path, 200, randomUUID());
  assert.equal(resumed.endAt, attempt.endAt);
  assert.deepEqual(resumed.timeSpent, [12]);
  assert.equal(resumed.position, 0);
  assert.equal(resumed.responses[0].answer, '0');
  assert.equal(resumed.warnings, 1);
  await sync(path, attempt.token, 2, '1', false, 409);
  await sync(path, resumed.token, 3, '2', true);
  await sync(path, resumed.token, 4, '1', false, 409);
  await enter(path, 410);
  assert.equal((await request(mine)).papers[0].status, 'Submitted');
  admin();
  const monitor = (await request(base + '/' + first + '/monitor')).rows[0];
  assert.equal(monitor.answered, 1);
  assert.equal(monitor.status, 'Submitted');
  const additional = await student(batchId);
  await control(multi, 'start', 1);
  await additional();
  const active = await enter(mine + '/' + multi);
  await request(mine + '/' + multi + '/sync', 'POST', {
    token: active.token,
    seq: 1,
    responses: [{ answer: '' }, { answer: '' }],
    submit: true,
  });
  await other();
  const second = await enter(mine + '/' + multi);
  assert.equal(second.sections[0].items[1].type, 'Integer');
  const payload = { token: second.token, seq: 1, responses: [{ answer: '1' }, { answer: '-7' }] };
  await request(mine + '/' + multi + '/sync', 'POST', payload);
  await db
    .collection('exam_papers')
    .updateOne({ _id: new ObjectId(multi) }, { $set: { endAt: new Date(Date.now() - 100) } });
  await request(mine + '/' + multi + '/sync', 'POST', { ...payload, seq: 2 }, 410);
  assert.equal((await request(mine)).papers[0].status, 'Auto-submitted');
  admin();
  const third = await create({
    ...paper,
    sections: [{ ...section, items: [{ id: shared, version: 1 }] }],
  });
  await control(third, 'start', 1);
  await login();
  const last = await enter(mine + '/' + third);
  admin();
  await control(third, 'cancel', 2);
  await login();
  await sync(mine + '/' + third, last.token, 1, '1', false, 410);
  admin();
  return {
    first,
    multi,
    third,
    login,
    other,
    teacher,
    batchId,
    extra,
    request,
    additional,
    student,
    windowDraft: {
      ...paper,
      duration: 60,
      sections: [{ ...section, items: [{ id: shared, version: 1 }] }],
    },
  };
}
