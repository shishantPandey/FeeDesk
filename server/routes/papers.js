import { windowTimes, settleWindow, clockAt, clockFields } from '../exams/timing.js';
import { check } from '../validation/fields.js';
import { objectId } from '../db/records.js';
import { scope, brief, phase, attemptState, validatePaper } from '../exams/papers.js';

export function registerPapers(route, db) {
  const { papers, attempts } = db;
  async function find(req) {
    const p = await papers.findOne({ _id: objectId(req.params.id), ...scope(req.auth) });
    check(p, 'Exam unavailable.', 404);
    return settleWindow(db, p);
  }
  function event(auth, action) {
    return {
      action,
      at: new Date(),
      by: auth.isAdmin ? auth.account.settings?.displayName || 'Administrator' : auth.account.name,
      actorId: String(auth.account._id),
    };
  }
  async function update(req, p, changes, action) {
    const filter = { _id: p._id, rev: p.rev };
    if (p.startAt && action !== 'cancel') filter.startAt = { $gt: new Date() };
    const r = await papers.updateOne(filter, {
      $set: { ...changes, updatedAt: new Date() },
      $inc: { rev: 1 },
      $push: { events: event(req.auth, action) },
    });
    check(r.matchedCount, 'Exam changed. Refresh and try again.', 409);
  }
  route('get', '/papers', 'viewExams', async ({ auth }, res) => {
    const data = await papers
      .find(scope(auth), { projection: { sections: 0, events: 0 } })
      .sort({ updatedAt: -1 })
      .toArray();
    res.json({
      papers: (await Promise.all(data.map((p) => settleWindow(db, p)))).map((p) => ({
        ...brief(p),
        rev: p.rev,
        batchIds: p.batchIds,
        release: auth.can('viewResults') ? p.release || 'hidden' : undefined,
      })),
    });
  });
  route('get', '/papers/:id', 'viewExams', async (req, res) => {
    const p = await find(req);
    const sections = p.sections.map(
      ({ name, marks, penalty, items, target, questionType, subjectIds }) => ({
        target,
        questionType,
        subjectIds,
        name,
        marks,
        penalty,
        count: items.length,
        ...(req.auth.can('viewQuestions')
          ? { items: items.map(({ id, code, version, type }) => ({ id, code, version, type })) }
          : {}),
      }),
    );
    res.json({ ...brief(p), rev: p.rev, batchIds: p.batchIds, sections, events: p.events });
  });
  async function save(req, res) {
    const old = req.params.id ? await find(req) : null;
    if (old)
      check(
        phase(old) === 'Draft' && old.rev === req.body.rev,
        'Only current drafts can be edited.',
        409,
      );
    const fields = await validatePaper(req.body, req.auth, db);
    if (old) {
      await update(req, old, fields, 'edit');
      return res.json({ id: old._id });
    }
    const { insertedId } = await papers.insertOne({
      ...fields,
      rev: 1,
      updatedAt: new Date(),
      events: [event(req.auth, 'create')],
    });
    res.status(201).json({ id: insertedId });
  }
  route('post', '/papers', 'buildPaper', save);
  route('put', '/papers/:id', 'buildPaper', save);
  route('post', '/papers/:id/control', 'viewExams', async (req, res) => {
    const { action, rev, startAt } = req.body;
    const rights = {
      start: 'startPaper',
      schedule: 'schedulePaper',
      unschedule: 'schedulePaper',
      cancel: 'cancelPaper',
    };
    check(
      typeof action === 'string' && Object.hasOwn(rights, action) && req.auth.can(rights[action]),
      'Exam permission required.',
      403,
    );
    const p = await find(req),
      status = phase(p);
    check(p.rev === rev && !['Closed', 'Cancelled'].includes(status), 'Exam changed or finished.', 409);
    let changes;
    if (action === 'cancel') changes = { cancelledAt: new Date() };
    else if (action === 'unschedule') {
      check(status === 'Scheduled', 'Only future exams can return to draft.', 409);
      changes = { startAt: null, lastStartAt: null, pauseLimitMs: null, endAt: null };
    } else {
      check(
        status === 'Draft' || (action === 'start' && status === 'Scheduled'),
        'Exam already scheduled or live.',
        409,
      );
      if (status === 'Draft') await validatePaper(p, req.auth, db);
      const start =
        action === 'start' ? new Date() : new Date(typeof startAt === 'string' ? startAt : NaN);
      check(
        Number.isFinite(+start) && (action === 'start' || start > Date.now()),
        'Choose a future opening time.',
      );
      const supplied = req.body.lastStartAt;
      const last =
        action === 'start' && status === 'Scheduled' && p.lastStartAt
          ? p.lastStartAt
          : action === 'start' && supplied === undefined
            ? new Date(+start + p.duration * 60000)
            : typeof supplied === 'string'
              ? supplied
              : NaN;
      changes = windowTimes(start, last, p.duration);
    }
    await update(req, p, changes, action);
    res.json({ ok: true });
  });
  route('post', '/papers/:id/recover', 'recoverAttempt', async (req, res) => {
    const p = await find(req);
    check(phase(p) === 'Live', 'Only live attempts can reconnect.', 409);
    const { attemptId, lastSeen } = req.body;
    check(typeof lastSeen === 'string' && Number.isFinite(Date.parse(lastSeen)), 'Invalid connection.');
    const entry = event(req.auth, 'Release connection');
    const record = await attempts.findOne(
      { _id: objectId(attemptId), paperId: p._id },
      { projection: clockFields },
    );
    check(
      record && !record.submittedAt && !clockAt(p, record).expired,
      'This attempt has finished.',
      409,
    );
    const timing = clockAt(p, record, entry.at);
    const saved = await attempts.updateOne(
      {
        _id: objectId(attemptId),
        paperId: p._id,
        submittedAt: null,
        lastSeen: new Date(lastSeen),
        released: { $ne: true },
        $expr: { $lt: ['$$NOW', timing.end] },
      },
      {
        $set: {
          released: true,
          pauseEligible: false,
          ...(record.deadline
            ? {
                deadline: timing.end,
                pauseMs: record.pauseMs + timing.credit,
                pauseCount: record.pauseCount + (timing.credit ? 1 : 0),
              }
            : {}),
        },
        $unset: { client: '', token: '' },
        $push: {
          events: {
            $each: [
              {
                kind:
                  'Connection released by ' +
                  entry.by +
                  (timing.credit ? ' · Network pause ' + (timing.credit / 1000).toFixed(1) + 's' : ''),
                at: entry.at,
              },
            ],
            $slice: -50,
          },
          recoveries: entry,
        },
      },
    );
    check(saved.matchedCount, 'The connection changed. Refresh monitoring and check again.', 409);
    res.json({ ok: true });
  });
  route('get', '/papers/:id/monitor', 'monitorPaper', async (req, res) => {
    const p = await find(req);
    const rows = await attempts
      .find(
        { paperId: p._id },
        {
          projection: {
            name: 1,
            code: 1,
            batchId: 1,
            roll: 1,
            ...clockFields,
            startedAt: 1,
            warnings: 1,
            answered: 1,
            position: 1,
            events: 1,
          },
        },
      )
      .sort({ batchId: 1, roll: 1 })
      .toArray();
    const started = new Set(rows.map((a) => a.code));
    const roster = await db.students
      .find(
        { batchId: { $in: p.batchIds.map(objectId) }, archivedAt: null },
        { projection: { name: 1, studentCode: 1, batchId: 1, rollNumber: 1 } },
      )
      .sort({ batchId: 1, rollNumber: 1 })
      .toArray();
    const waiting = roster
      .filter((s) => !started.has(s.studentCode))
      .map((s) => ({
        code: s.studentCode,
        name: s.name,
        batchId: String(s.batchId),
        roll: s.rollNumber,
      }));
    res.json({
      now: Date.now(),
      phase: phase(p),
      rows: rows.map((a) => {
        const timing = clockAt(p, a);
        return {
          ...a,
          status: attemptState(p, a),
          deadline: timing.end,
          pauseMs: (a.pauseMs || 0) + timing.credit,
        };
      }),
      waiting,
    });
  });
}
