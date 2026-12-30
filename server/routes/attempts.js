import { clockAt, clockFields, clockPayload, beginClock, reconnect } from '../exams/timing.js';
import { randomInt, randomUUID } from 'node:crypto';
import { check } from '../validation/fields.js';
import { objectId } from '../db/records.js';
import { brief, phase, items, material, attemptState } from '../exams/papers.js';

function makeOrder(p) {
  let index = 0;
  return p.sections.flatMap((s) => {
    const order = s.items.map(() => index++);
    if (p.shuffle)
      for (let i = order.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [order[i], order[j]] = [order[j], order[i]];
      }
    return order;
  });
}
function validateResponses(p, responses) {
  const questions = items(p);
  check(Array.isArray(responses) && responses.length === questions.length, 'Invalid response count.');
  return responses.map((r, i) => {
    const answer = r?.answer;
    check(
      typeof answer === 'string' &&
        (answer === '' || (questions[i].type === 'MCQ' ? /^[0-3]$/ : /^-?[0-9]{1,12}$/).test(answer)),
      'Invalid answer.',
    );
    return {
      answer,
      marked: r.marked === true,
      visited: r.visited === true || answer !== '' || r.marked === true,
    };
  });
}
export function registerAttempts(route, { papers, attempts, versions, images }) {
  const path = '/mine/:id';
  const identity = (req) => ({ paperId: objectId(req.params.id), studentId: req.auth.student._id });
  const eligible = (req) => ({ batchIds: String(req.auth.student.batchId), startAt: { $type: 'date' } });
  async function live(req, light = false, includeTypes = false) {
    const p = await papers.findOne(
      { _id: objectId(req.params.id), ...eligible(req) },
      light
        ? {
            projection: {
              lastStartAt: 1,
              pauseLimitMs: 1,
              startAt: 1,
              endAt: 1,
              cancelledAt: 1,
              count: 1,
              duration: 1,
              ...(includeTypes ? { 'sections.items.type': 1 } : {}),
            },
          }
        : {},
    );
    check(p, 'Exam unavailable.', 404);
    check(phase(p) === 'Live', 'This exam is not open. Return to My tests.', 410);
    return p;
  }
  route('get', '/mine', 'student', async (req, res) => {
    const rows = await papers
      .find(eligible(req), { projection: { events: 0, sections: 0 } })
      .sort({ startAt: -1 })
      .toArray();
    const taken = await attempts
      .find({ studentId: req.auth.student._id }, { projection: { paperId: 1, ...clockFields } })
      .toArray();
    const byPaper = new Map(taken.map((a) => [String(a.paperId), a]));
    res.json({
      now: Date.now(),
      papers: rows.map((p) => {
        const attempt = byPaper.get(String(p._id));
        return {
          ...brief(p),
          status: attemptState(p, attempt),
          deadline: attempt ? clockAt(p, attempt).end : undefined,
          hasResult: Boolean(
            attempt && phase(p) === 'Closed' && ['scores', 'review'].includes(p.release),
          ),
        };
      }),
    });
  });
  route('post', path + '/enter', 'student', async (req, res) => {
    const p = await live(req),
      student = req.auth.student,
      key = identity(req);
    const client = req.body.client;
    check(typeof client === 'string' && /^[a-f0-9-]{36}$/.test(client), 'Invalid browser identifier.');
    const previous = await attempts.findOne(key);
    const now = new Date(),
      token = randomUUID();
    let a;
    if (previous) {
      check(!previous.submittedAt, 'Already submitted.', 410);
      const { changes, event, deadline } = reconnect(
        p,
        previous,
        now,
        previous.client === client && req.body.focused !== false,
      );
      a = await attempts.findOneAndUpdate(
        {
          ...key,
          lastSeen: previous.lastSeen,
          seq: previous.seq,
          $expr: { $lt: ['$$NOW', deadline] },
          submittedAt: null,
          $or: [{ released: true }, { client }, { lastSeen: { $lt: new Date(Date.now() - 45000) } }],
        },
        {
          $set: { ...changes, client, token, released: false },
          ...(event ? { $push: { events: { $each: [event], $slice: -50 } } } : {}),
        },
        { returnDocument: 'after' },
      );
      check(a, 'Active in another tab or device. Close it and wait 45 seconds.', 409);
    } else {
      a = {
        ...key,
        ...beginClock(p, now),
        startedAt: now,
        lastSeen: now,
        client,
        token,
        order: makeOrder(p),
        seq: 0,
        answered: 0,
        warnings: 0,
        events: [],
        name: student.name,
        code: student.studentCode,
        roll: student.rollNumber,
        batchId: String(student.batchId),
        responses: items(p).map(() => ({ answer: '', visited: false, marked: false })),
      };
      await attempts.insertOne(a);
    }
    const sections = await material(p, versions);
    const active = await live(req, true);
    check(!clockAt(active, a).expired, 'Time is up.', 410);
    res.json({
      paper: { ...brief(p), endAt: a.deadline || p.endAt },
      ...clockPayload(p, a),
      sections,
      order: a.order,
      token,
      seq: a.seq,
      responses: a.responses,
      warnings: a.warnings,
      position: a.position,
      timeSpent: a.timeSpent,
    });
  });
  route('get', path + '/image/:index/:slot', 'student', async (req, res) => {
    const p = await live(req),
      { index, slot } = req.params;
    check(/^\d{1,3}$/.test(index) && /^(prompt|[0-3])$/.test(slot), 'Diagram unavailable.', 404);
    const item = items(p)[Number(index)];
    const attempt = await attempts.findOne(
      { ...identity(req), submittedAt: null },
      { projection: clockFields },
    );
    check(item && attempt && !attempt.released, 'Diagram unavailable.', 404);
    const timing = clockAt(p, attempt);
    check(!timing.expired && !timing.paused, 'Attempt is paused or finished.', 410);
    const v = await versions.findOne({ _id: item.versionId }, { projection: { 'content.images': 1 } });
    const hash = v?.content.images[slot];
    const image = hash && (await images.findOne({ _id: hash }));
    check(image, 'Diagram unavailable.', 404);
    res.type('webp').send(Buffer.from(image.bytes.buffer));
  });
  route('post', path + '/sync', 'student', async (req, res) => {
    const { token, seq, responses, submit, events = [] } = req.body;
    const p = await live(req, true, responses !== undefined);
    check(typeof token === 'string' && Number.isSafeInteger(seq) && seq > 0, 'Invalid save request.');
    check(
      Array.isArray(events) &&
        events.length <= 20 &&
        events.every((e) => ['Tab hidden', 'Fullscreen exited', 'Focus lost'].includes(e)),
      'Invalid event.',
    );
    const key = { ...identity(req), token };
    const attempt = await attempts.findOne(key, { projection: { ...clockFields, seq: 1 } });
    check(attempt && attempt.seq <= seq, 'Attempt changed. Reopen My tests.', 409);
    const now = new Date();
    if (attempt.seq === seq) {
      check(Boolean(attempt.submittedAt) === (submit === true), 'Save conflict. Reopen My tests.', 409);
      return res.json({ ...clockPayload(p, attempt, now), submitted: !!attempt.submittedAt });
    }
    check(!attempt.submittedAt, 'Already submitted.', 409);
    const eligible = req.body.focused === true && !events.length;
    const { changes, event, deadline } = reconnect(p, attempt, now, eligible);
    changes.seq = seq;
    const { position, timeSpent } = req.body;
    if (position !== undefined) {
      check(Number.isInteger(position) && position >= 0 && position < p.count, 'Invalid position.');
      changes.position = position;
    }
    if (timeSpent !== undefined) {
      check(
        Array.isArray(timeSpent) &&
          timeSpent.length === p.count &&
          timeSpent.every((n) => Number.isInteger(n) && n >= 0 && n <= p.duration * 60) &&
          timeSpent.reduce((a, b) => a + b, 0) <= p.duration * 60,
        'Invalid timing data.',
      );
      changes.timeSpent = timeSpent;
    }
    if (responses !== undefined) {
      changes.responses = validateResponses(p, responses);
      changes.answered = changes.responses.filter((r) => r.answer !== '').length;
    }
    if (submit === true) changes.submittedAt = now;
    const update = { $set: changes };
    if (events.length) update.$inc = { warnings: events.length };
    const log = events.map((kind) => ({ kind, at: now }));
    if (event) log.push(event);
    if (log.length) update.$push = { events: { $each: log, $slice: -50 } };
    check(Date.now() < p.endAt.getTime(), 'Time is up.', 410);
    const result = await attempts.updateOne(
      {
        ...key,
        submittedAt: null,
        result: { $exists: false },
        seq: attempt.seq,
        lastSeen: attempt.lastSeen,
        $expr: { $lt: ['$$NOW', deadline] },
      },
      update,
    );
    if (!result.matchedCount) {
      const existing = await attempts.findOne(key, { projection: { seq: 1, ...clockFields } });
      check(existing && existing.seq === seq, 'Attempt changed. Reopen My tests.', 409);
      check(Boolean(existing.submittedAt) === (submit === true), 'Save conflict. Reopen My tests.', 409);
      return res.json({ ...clockPayload(p, existing), submitted: !!existing.submittedAt });
    }
    res.json({ ...clockPayload(p, changes), submitted: submit === true });
  });
}
