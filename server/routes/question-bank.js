import { ObjectId } from 'mongodb';
import { randomBytes } from 'node:crypto';
import { check } from '../validation/fields.js';
import { objectId } from '../db/records.js';
import { inScope, questionAccess, settings } from '../exams/config.js';
import { text, questionContent } from '../exams/questions.js';

function filterFor(auth) {
  const filter = {};
  for (const [field, key] of [
    ['examSubjects', 'subjectId'],
    ['examBatches', 'batchId'],
  ]) {
    if (!inScope(auth, field, '*')) filter[key] = { $in: auth.account[field] || [] };
  }
  return filter;
}
const author = (auth) =>
  auth.isAdmin ? auth.account.settings?.displayName || 'Administrator' : auth.account.name;
const stale = 'This question changed. Reopen it to continue.';
function summary(q, auth) {
  const { history, log, ...rest } = q;
  return { ...rest, version: history.length, access: questionAccess(auth, q) };
}
function visibleContent(content, access) {
  if (access.keys) return content;
  const { answer, solution, images, ...publicPart } = content;
  const { solution: privateDiagram, ...visible } = images;
  return { ...publicPart, images: visible };
}
export function registerBank(route, { subjects, chapters, questions, versions, images, batches }) {
  async function find(req, id = req.params.id) {
    const q = await questions.findOne({ _id: objectId(id), ...filterFor(req.auth) });
    check(q, 'Question unavailable.', 404);
    return q;
  }
  async function version(q, num) {
    const key = q.history[(num === undefined ? q.history.length : Number(num)) - 1];
    check(key, 'Version not found.', 404);
    return versions.findOne({ _id: key, questionId: q._id });
  }

  route('get', '/catalog', 'viewExams', async ({ auth }, res) => {
    const allowed = async (collection, scope, projection) =>
      collection
        .find(
          inScope(auth, scope, '*') ? {} : { _id: { $in: (auth.account[scope] || []).map(objectId) } },
          { projection },
        )
        .sort({ name: 1 })
        .toArray();
    const [list, groups] = await Promise.all([
      allowed(subjects, 'examSubjects', { name: 1, classNo: 1 }),
      allowed(batches, 'examBatches', { name: 1, batchClass: 1 }),
    ]);
    const units = await chapters
      .find({ subjectId: { $in: list.map((s) => String(s._id)) } })
      .sort({ name: 1 })
      .toArray();
    res.json({
      subjects: list,
      chapters: units,
      batches: groups,
      allBatches: inScope(auth, 'examBatches', '*'),
      allSubjects: inScope(auth, 'examSubjects', '*'),
      settings,
    });
  });

  route('post', '/catalog', 'manageSubjects', async ({ auth, body }, res) => {
    const { kind, id } = body;
    const name = text(body.name, 80),
      key = name.toLowerCase();
    const subject = kind === 'subject';
    check(subject || kind === 'chapter', 'Invalid category.');
    const subjectId = subject ? id : body.subjectId;
    check(inScope(auth, 'examSubjects', subjectId || '*'), 'Subject access required.', 403);
    const collection = subject ? subjects : chapters;
    const data = { name, key };
    if (subject) {
      check(
        Number.isInteger(body.classNo) && body.classNo >= 1 && body.classNo <= 12,
        'Choose class 1 to 12.',
      );
      data.classNo = body.classNo;
    } else {
      check(await subjects.findOne({ _id: objectId(subjectId) }), 'Unknown subject.');
      data.subjectId = subjectId;
      data.topics = [
        ...new Set(
          text(body.topics, 2000, false)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ];
      check(
        data.topics.every((s) => s.length <= 100),
        'Use up to 100 characters per topic.',
      );
    }
    if (id) {
      const scope = subject ? { classNo: data.classNo } : { subjectId };
      const result = await collection.updateOne({ _id: objectId(id), ...scope }, { $set: data });
      check(result.matchedCount, 'Cannot move an existing subject or chapter.');
    } else await collection.insertOne(data);
    res.json({ ok: true });
  });

  route('get', '/questions', 'viewQuestions', async ({ auth, query }, res) => {
    const filter = filterFor(auth);
    const where = {};
    for (const k of ['subjectId', 'chapterId', 'batchId', 'status', 'difficulty', 'type', 'authorId'])
      if (query[k]) where[k] = query[k];
    if (query.subjectIds) where.subjectId = { $in: query.subjectIds.split(',') };
    if (query.forBatches) {
      const ids = query.forBatches.split(',');
      where.batchId = ids.length === 1 ? { $in: ['', ids[0]] } : '';
    }
    if (query.mine) where.authorId = String(auth.account._id);
    if (query.search) {
      const regex = new RegExp(text(query.search, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      where.$or = ['prompt', 'tags', 'topic', 'code', 'creator'].map((k) => ({ [k]: regex }));
    }
    const match = { $and: [filter, where] };
    const [total, counts] = await Promise.all([
      questions.countDocuments(match),
      query.builder
        ? []
        : questions
            .aggregate([{ $match: filter }, { $group: { _id: '$status', count: { $sum: 1 } } }])
            .toArray(),
    ]);
    const pages = Math.max(1, Math.ceil(total / settings.pageSize));
    const page = Math.min(pages, Math.max(1, parseInt(query.page, 10) || 1));
    const rows = await questions
      .find(match, { projection: { log: 0 } })
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * settings.pageSize)
      .limit(settings.pageSize)
      .toArray();
    res.json({
      rows: rows.map((q) => summary(q, auth)),
      total,
      page,
      pages,
      counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    });
  });

  route('get', '/questions/:id', 'viewQuestions', async (req, res) => {
    const q = await find(req);
    const v = await version(q, req.query.version);
    const head = summary(q, req.auth);
    res.json({
      ...head,
      content: visibleContent(v.content, head.access),
      log: head.access.keys ? q.log : q.log.map(({ note, ...event }) => event),
      selected: v.number,
    });
  });
  route('get', '/questions/:id/images/:slot', 'viewQuestions', async (req, res) => {
    const q = await find(req);
    const v = await version(q, req.query.version);
    const slots = visibleContent(v.content, questionAccess(req.auth, q)).images;
    const slot = req.params.slot;
    check(Object.hasOwn(slots, slot), 'Diagram unavailable.', 404);
    const img = await images.findOne({ _id: slots[slot] });
    check(img, 'Diagram unavailable.', 404);
    res.type('webp').send(Buffer.from(img.bytes.buffer));
  });

  async function save(req, res) {
    const { auth, body } = req;
    const old = req.params.id ? await find(req) : null;
    if (old) {
      check(questionAccess(auth, old).edit, 'Editing not permitted.', 403);
      check(body.rev === old.rev, stale, 409);
    }
    const { subjectId, chapterId, batchId } = body;
    check(
      typeof subjectId === 'string' && typeof batchId === 'string' && typeof chapterId === 'string',
      'Invalid syllabus.',
    );
    check(
      inScope(auth, 'examSubjects', subjectId) && inScope(auth, 'examBatches', batchId || '*'),
      'Outside your assigned subjects or batches.',
      403,
    );
    const subject = await subjects.findOne({ _id: objectId(subjectId) });
    const chapter = await chapters.findOne({ _id: objectId(chapterId), subjectId });
    check(subject && chapter, 'Choose a subject and chapter.');
    if (batchId)
      check(
        await batches.findOne({ _id: objectId(batchId), batchClass: String(subject.classNo) }),
        'Choose a batch in this class.',
      );
    if (old)
      check(
        old.subjectId === subjectId && old.batchId === batchId,
        'Duplicate the question to change its access scope.',
      );
    let prior = old ? await version(old) : null;
    if (!old && body.copyFrom) {
      const source = await find(req, body.copyFrom.id);
      check(questionAccess(auth, source).duplicate, 'Copying not permitted.', 403);
      prior = await version(source, body.copyFrom.version);
    }
    const content = await questionContent(body, prior?.content, images);
    Object.assign(content, {
      subjectId,
      chapterId,
      batchId,
      subject: subject.name,
      chapter: chapter.name,
      classNo: subject.classNo,
    });
    const id = old ? old._id : new ObjectId(),
      now = new Date(),
      number = (old?.history.length || 0) + 1;
    const { insertedId } = await versions.insertOne({
      questionId: id,
      number,
      content,
      createdAt: now,
      by: String(auth.account._id),
    });
    const { prompt, type, difficulty, tags, topic } = content;
    const changes = {
      subjectId,
      chapterId,
      batchId,
      prompt,
      type,
      difficulty,
      tags,
      topic,
      status: 'Draft',
      updatedAt: now,
    };
    const event = {
      action: 'Draft',
      by: author(auth),
      accountId: String(auth.account._id),
      at: now,
      number,
    };
    // Only a version attached by the successful compare-and-set is accessible.
    if (old) {
      const result = await questions.updateOne(
        { _id: id, rev: old.rev },
        { $set: changes, $inc: { rev: 1 }, $push: { history: insertedId, log: event } },
      );
      if (!result.matchedCount) await versions.deleteOne({ _id: insertedId });
      check(result.matchedCount, stale, 409);
    } else {
      await questions.insertOne({
        _id: id,
        ...changes,
        code: 'Q-' + randomBytes(5).toString('hex').toUpperCase(),
        authorId: String(auth.account._id),
        creator: author(auth),
        createdAt: now,
        history: [insertedId],
        rev: 1,
        log: [event],
      });
    }
    res.status(old ? 200 : 201).json({ id, rev: (old?.rev || 0) + 1 });
  }
  route('post', '/questions', 'createQuestion', save);
  route('put', '/questions/:id', 'viewQuestions', save);
  route('post', '/questions/:id/status', 'viewQuestions', async (req, res) => {
    const q = await find(req),
      { action, rev } = req.body;
    check(rev === q.rev, stale, 409);
    const access = questionAccess(req.auth, q);
    const choices = {
      submit: access.submit && 'Pending',
      approve: access.review && 'Approved',
      return: access.review && 'Changes requested',
      archive: access.archive && q.status !== 'Archived' && 'Archived',
      restore: access.archive && q.status === 'Archived' && 'Draft',
    };
    check(
      typeof action === 'string' && Object.hasOwn(choices, action) && choices[action],
      'Action unavailable.',
      403,
    );
    const status = choices[action],
      at = new Date();
    const note = text(req.body.note ?? '', 500, action === 'return');
    const result = await questions.updateOne(
      { _id: q._id, rev },
      {
        $set: { status, updatedAt: at },
        $inc: { rev: 1 },
        $push: {
          log: {
            action: action === 'restore' ? 'Restored to draft' : status,
            by: author(req.auth),
            accountId: String(req.auth.account._id),
            at,
            number: q.history.length,
            note,
          },
        },
      },
    );
    check(result.matchedCount, stale, 409);
    res.json({ ok: true });
  });
}
