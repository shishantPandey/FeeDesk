import assert from 'node:assert/strict';
import sharp from 'sharp';

export async function exerciseBank(call, asAdmin) {
  const catalog = '/exams/catalog',
    bank = '/exams/questions';
  async function request(path, method, payload, status = 200) {
    const res = await call(path, method, payload);
    assert.equal(res.status, status, path + ' ' + (res.body.error || res.status));
    return res.body;
  }
  const subject = { kind: 'subject', name: 'Physics', classNo: 12 };
  await request(catalog, 'POST', subject);
  await request(catalog, 'POST', subject, 409);
  const subjectId = (await request(catalog)).subjects[0]._id;
  await request(catalog, 'POST', {
    kind: 'chapter',
    subjectId,
    name: 'Motion',
    topics: 'Velocity, Speed',
  });
  const chapterId = (await request(catalog)).chapters[0]._id;
  const batchId = (
    await request('/batches', 'POST', { name: 'Science', batchClass: '12', monthlyFee: '500' }, 201)
  ).id;
  const png = (
    await sharp({ create: { width: 4, height: 4, channels: 3, background: 'red' } })
      .png()
      .toBuffer()
  ).toString('base64');
  const draft = {
    subjectId,
    chapterId,
    batchId,
    topic: 'Speed',
    tags: 'kinematics',
    source: '',
    prompt: 'Calculate $2+2$',
    type: 'MCQ',
    difficulty: 'Medium',
    options: ['1', '2', '3', '4'],
    answer: '3',
    marks: 4,
    penalty: 1,
    seconds: 120,
    solution: 'Four',
    images: { prompt: png, solution: png },
  };
  for (const changes of [
    { options: ['1', '1', '2', '4'] },
    { answer: '5' },
    { prompt: '$missing' },
    { images: { prompt: 'abcd' } },
    { marks: 0 },
  ]) {
    await request(bank, 'POST', { ...draft, ...changes }, 400);
  }
  const { id } = await request(bank, 'POST', draft, 201);
  const shared = await request(bank, 'POST', { ...draft, batchId: '' }, 201);
  await request('/batches/' + batchId, 'DELETE', undefined, 409);
  const url = bank + '/' + id;
  assert.equal((await request(bank + '?search=%2B')).total, 2);
  const teacher = {
    name: 'Science teacher',
    username: 'scienceauthor',
    password: 'teach123',
    permissions: ['createQuestion', 'editOwnQuestion', 'approveQuestion'],
    examSubjects: [subjectId],
    examBatches: [batchId],
  };
  await request('/teachers', 'POST', teacher, 201);
  await request('/login', 'POST', { username: teacher.username, password: teacher.password });
  assert.equal((await request(bank)).total, 1);
  await request(bank + '/' + shared.id, 'GET', undefined, 404);
  await request(bank, 'POST', { ...draft, batchId: '' }, 403);
  await request(bank, 'POST', { ...draft, subjectId: 'wrong' }, 403);
  await request(catalog, 'POST', subject, 403);
  const preview = (await request(url)).content;
  assert.ok(preview.images.prompt);
  assert.equal(preview.answer, undefined);
  assert.equal(preview.solution, undefined);
  assert.equal(preview.images.solution, undefined);
  await request(url + '/images/solution', 'GET', undefined, 404);
  await request(url, 'PUT', { ...draft, rev: 1 }, 403);
  await request(
    bank,
    'POST',
    { ...draft, images: { solution: 'keep' }, copyFrom: { id, version: 1 } },
    403,
  );
  const own = bank + '/' + (await request(bank, 'POST', draft, 201)).id;
  assert.equal((await request(own)).content.answer, '3');
  const transition = (action, rev, status = 200, note = '') =>
    request(own + '/status', 'POST', { action, rev, note }, status);
  await transition('submit', 1);
  await transition('approve', 2, 403);
  asAdmin();
  await transition('return', 2, 400);
  await transition('return', 2, 200, 'Use an integer.');
  const revised = {
    ...draft,
    rev: 3,
    type: 'Integer',
    answer: '-23',
    options: [],
    images: { prompt: 'keep' },
  };
  await request(own, 'PUT', revised);
  await request(own, 'PUT', revised, 409);
  assert.equal((await request(own + '?version=1')).content.type, 'MCQ');
  const current = await request(own);
  assert.equal(current.content.answer, '-23');
  assert.equal(current.version, 2);
  assert.equal(current.status, 'Draft');
  await transition('submit', 4);
  await transition('approve', 5);
  assert.equal((await request(bank + '?status=Approved')).total, 1);
  await transition('archive', 6);
  await request(own, 'PUT', { ...revised, rev: 7 }, 403);
  await transition('restore', 7);
  assert.equal((await request(own)).status, 'Draft');
  return { request, batchId, subjectId, id, shared: shared.id, draft };
}
