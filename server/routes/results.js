import { clockFields, clockAt, settleWindow } from '../exams/timing.js';
import { canCorrect, registerCorrections } from '../exams/corrections.js';
import { objectId } from '../db/records.js';
import { check } from '../validation/fields.js';
import { scope, phase, items, attemptState } from '../exams/papers.js';
import { grade, rankResults, gradingKey, analysis, points, round } from '../exams/scoring.js';

const published = ['scores', 'review'];
const current = (p, a) => a?.result && (a.result.keyRevision ?? 0) === (p.keyRevision ?? 0);
const publicResult = ({ verdicts, keyRevision, ...summary }) => summary;
const info = (p) => ({
  id: p._id,
  title: p.title,
  total: p.total,
  count: p.count,
  endAt: p.endAt,
  release: p.release || 'hidden',
});
const projection = {
  keyRevision: 1,
  title: 1,
  total: 1,
  count: 1,
  endAt: 1,
  release: 1,
  startAt: 1,
  cancelledAt: 1,
};

export function registerResults(route, db) {
  const { attempts, papers, versions, images } = db;
  const building = new Map();
  async function closed(req, staff) {
    const filter = {
      _id: objectId(req.params.id),
      ...(staff ? scope(req.auth) : { release: { $in: published } }),
    };
    const paper = await papers.findOne(filter);
    check(paper, 'Results unavailable.', 404);
    if (staff) await settleWindow(db, paper);
    check(phase(paper) === 'Closed', 'Results are available only after the test closes.', 409);
    return paper;
  }
  // Closed attempts are immutable. Store compact scores once, without any key or solution.
  async function calculate(p, key) {
    const rows = await attempts
      .find({ paperId: p._id }, { projection: { batchId: 1, 'responses.answer': 1, seq: 1 } })
      .toArray();
    const scores = rows.map((a) => ({
      ...grade(key, a.responses),
      keyRevision: p.keyRevision ?? 0,
      batchId: a.batchId,
      id: a._id,
      seq: a.seq,
    }));
    rankResults(scores);
    if (!scores.length) return;
    const write = await attempts.bulkWrite(
      scores.map(({ id, seq, ...result }) => ({
        updateOne: {
          filter: {
            _id: id,
            seq,
            $or: [
              { 'result.keyRevision': { $exists: false } },
              { 'result.keyRevision': { $lte: result.keyRevision } },
            ],
          },
          update: { $set: { result } },
        },
      })),
    );
    check(write.matchedCount === scores.length, 'An attempt changed. Refresh results.', 409);
  }
  async function prepare(p, key) {
    const id = String(p._id) + '-' + (p.keyRevision ?? 0);
    if (!building.has(id)) {
      building.set(
        id,
        (async () => {
          const missing = await attempts.findOne(
            { paperId: p._id, 'result.keyRevision': { $ne: p.keyRevision ?? 0 } },
            { projection: { _id: 1 } },
          );
          if (missing) await calculate(p, key);
        })().finally(() => building.delete(id)),
      );
    }
    await building.get(id);
  }
  const staffPath = '/papers/:id/results';
  registerCorrections(route, staffPath, db, closed, prepare);
  route('post', staffPath, 'viewResults', async (req, res) => {
    const p = await closed(req, true);
    const key = await gradingKey(p, versions);
    await prepare(p, key);
    const rows = await attempts
      .find(
        { paperId: p._id },
        {
          projection: {
            result: 1,
            name: 1,
            roll: 1,
            code: 1,
            submittedAt: 1,
            ...clockFields,
            startedAt: 1,
            studentId: 1,
          },
        },
      )
      .sort({ 'result.score': -1, code: 1 })
      .toArray();
    check(
      rows.every((a) => current(p, a)),
      'Refresh to include the latest attempt.',
      409,
    );
    const selected = req.body.batchId;
    check(!selected || p.batchIds.includes(selected), 'Invalid batch.');
    const group = rows.filter((a) => !selected || a.result.batchId === selected);
    const stats = analysis(
      key,
      group.map((a) => a.result),
    );
    const ranking = group.map((a) => ({
      ...publicResult(a.result),
      name: a.name,
      code: a.code,
      roll: a.roll,
      status: attemptState(p, a),
      studentId: req.auth.can('students') ? a.studentId : undefined,
      minutes: round(
        Math.max(
          0,
          Math.min(
            (a.submittedAt || clockAt(p, a).end) - a.startedAt - (a.pauseMs || 0),
            p.duration * 60000,
          ),
        ) / 60000,
      ),
    }));
    const corrections = canCorrect(req.auth)
      ? {
          keys: items(p).map((q, i) => ({
            id: q.id,
            code: q.code,
            type: q.type,
            version: q.version,
            answer: key[i].answer,
            changed: !!p.corrections?.[q.id],
          })),
          log: p.keyChanges || [],
        }
      : undefined;
    res.json({ paper: info(p), rev: p.rev, stats, ranking, participants: rows.length, corrections });
  });
  route('post', staffPath + '/release', 'publishResults', async (req, res) => {
    const p = await closed(req, true);
    const { release, rev } = req.body;
    check(['hidden', ...published].includes(release), 'Invalid release mode.');
    check(
      release !== 'review' || req.auth.can('viewAnswerKeys'),
      'Answer-key permission required.',
      403,
    );
    check(
      rev === p.rev && release !== (p.release || 'hidden'),
      'Refresh the paper before changing results.',
      409,
    );
    if (release !== 'hidden') {
      await prepare(p, await gradingKey(p, versions));
      check(
        await attempts.findOne(
          { paperId: p._id, result: { $exists: true } },
          { projection: { _id: 1 } },
        ),
        'No attempts to publish.',
        409,
      );
    }
    const { account, isAdmin } = req.auth;
    const at = new Date();
    const event = {
      action: {
        scores: 'Published scores only',
        review: 'Published scores and solutions',
        hidden: 'Withdrew results',
      }[release],
      at,
      by: isAdmin ? account.settings?.displayName || 'Administrator' : account.name,
      actorId: String(account._id),
    };
    const saved = await papers.updateOne(
      { _id: p._id, rev },
      { $set: { release, updatedAt: at }, $inc: { rev: 1 }, $push: { events: event } },
    );
    check(saved.matchedCount, 'Release changed. Refresh and try again.', 409);
    res.json({ ok: true });
  });

  async function history(req, res, staff) {
    if (staff) check(req.auth.can('students'), 'Student access required.', 403);
    const studentId = staff ? objectId(req.params.studentId) : req.auth.student._id;
    const filter = staff ? scope(req.auth) : { release: { $in: published } };
    const taken = await attempts
      .find(
        { studentId, result: { $exists: true } },
        { projection: { paperId: 1, result: 1, submittedAt: 1 } },
      )
      .toArray();
    const byId = new Map(taken.map((a) => [String(a.paperId), a]));
    const exams = await papers
      .find({ ...filter, _id: { $in: taken.map((a) => a.paperId) } }, { projection })
      .sort({ endAt: -1 })
      .toArray();
    const rows = exams
      .filter((p) => phase(p) === 'Closed' && current(p, byId.get(String(p._id))))
      .map((p) => {
        const a = byId.get(String(p._id));
        return { ...info(p), ...publicResult(a.result), status: attemptState(p, a) };
      });
    res.json({ rows });
  }
  route('get', '/results', 'student', (req, res) => history(req, res, false));
  route('get', '/results/student/:studentId', 'viewResults', (req, res) => history(req, res, true));
  async function own(req, review = false) {
    const p = await closed(req, false);
    check(!review || p.release === 'review', 'Solutions have not been released.', 403);
    const a = await attempts.findOne(
      { studentId: req.auth.student._id, paperId: p._id, result: { $exists: true } },
      { projection: { result: 1, order: 1, responses: 1, timeSpent: 1 } },
    );
    check(current(p, a), 'No results available.', 404);
    return { p, a };
  }
  async function report(p, a, res) {
    const key = await gradingKey(p, versions);
    const { subjects, sections, chapters } = analysis(key, [a.result]);
    res.json({ paper: info(p), result: publicResult(a.result), subjects, sections, chapters });
  }
  route('get', '/results/:id', 'student', async (req, res) => {
    const { p, a } = await own(req);
    await report(p, a, res);
  });
  route('get', staffPath + '/student/:studentId', 'viewResults', async (req, res) => {
    check(req.auth.can('students'), 'Student access required.', 403);
    const p = await closed(req, true);
    const a = await attempts.findOne(
      { paperId: p._id, studentId: objectId(req.params.studentId), result: { $exists: true } },
      { projection: { result: 1 } },
    );
    check(current(p, a), 'No result available.', 404);
    await report(p, a, res);
  });
  route('get', '/results/:id/review', 'student', async (req, res) => {
    const { p, a } = await own(req, true);
    const list = items(p);
    const docs = await versions.find({ _id: { $in: list.map((i) => i.versionId) } }).toArray();
    const versionsById = new Map(docs.map((v) => [String(v._id), v.content]));
    const sections = p.sections.flatMap((s) => s.items.map(() => s));
    const questions = a.order.map((i) => {
      const { marks, penalty, name } = sections[i];
      const v = versionsById.get(String(list[i].versionId));
      const { prompt, options, answer, solution, type, seconds, subject, chapter, topic } = v;
      const correction = p.corrections?.[list[i].id];
      const verdict = a.result.verdicts[i];
      return {
        prompt,
        options,
        answer: correction?.answer ?? answer,
        solution: correction?.solution ?? solution,
        corrected: !!correction,
        type,
        seconds,
        subject,
        chapter,
        topic,
        marks,
        penalty,
        section: name,
        index: i,
        slots: Object.keys(v.images).filter((slot) => !correction || slot !== 'solution'),
        spent: a.timeSpent?.[i],
        chosen: a.responses[i].answer,
        marked: a.responses[i].marked,
        verdict,
        score: points({ marks, penalty }, verdict),
      };
    });
    res.json({ questions });
  });
  route('get', '/results/:id/images/:index/:slot', 'student', async (req, res) => {
    const { p } = await own(req, true);
    const { index, slot } = req.params;
    check(
      /^\d{1,3}$/.test(index) && /^(prompt|solution|[0-3])$/.test(slot),
      'Diagram unavailable.',
      404,
    );
    const item = items(p)[Number(index)];
    check(slot !== 'solution' || !p.corrections?.[item?.id], 'Diagram unavailable.', 404);
    const v =
      item && (await versions.findOne({ _id: item.versionId }, { projection: { 'content.images': 1 } }));
    const hash = v?.content.images[slot];
    const img = hash && (await images.findOne({ _id: hash }));
    check(img, 'Diagram unavailable.', 404);
    res.type('webp').send(Buffer.from(img.bytes.buffer));
  });
}
