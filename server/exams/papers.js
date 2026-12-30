import { clockAt } from './timing.js';
import { check } from '../validation/fields.js';
import { objectId } from '../db/records.js';
import { text } from './questions.js';
import { inScope } from './config.js';

export function phase(p, now = new Date()) {
  if (p.cancelledAt) return 'Cancelled';
  if (!p.startAt) return 'Draft';
  return now < p.startAt ? 'Scheduled' : now < p.endAt ? 'Live' : 'Closed';
}
export function attemptState(p, a, now = new Date()) {
  const status = phase(p, now);
  if (status === 'Cancelled') return status;
  if (a?.submittedAt) return 'Submitted';
  if (status === 'Closed') return a ? 'Auto-submitted' : 'Absent';
  if (!a) return p.lastStartAt && now > p.lastStartAt ? 'Entry closed' : status;
  const clock = clockAt(p, a, now);
  if (clock.expired) return 'Auto-submitted';
  return clock.paused ? 'Paused' : 'In progress';
}
export function scope(auth) {
  const filter = {};
  for (const [field, key] of [
    ['examSubjects', 'subjectIds'],
    ['examBatches', 'batchIds'],
  ]) {
    if (!inScope(auth, field, '*'))
      filter[key] = { $not: { $elemMatch: { $nin: auth.account[field] || [] } } };
  }
  if (!inScope(auth, 'examBatches', '*')) filter.shared = false;
  return filter;
}
export const items = (p) => p.sections.flatMap((s) => s.items);
function integer(v, min, max) {
  check(Number.isInteger(v) && v >= min && v <= max, 'Check duration, marks and penalty.');
  return v;
}
export async function validatePaper(body, auth, { questions, batches }) {
  const title = text(body.title, 120),
    instructions = text(body.instructions ?? '', 3000, false);
  const { batchIds, sections } = body;
  check(
    Array.isArray(batchIds) && batchIds.length && batchIds.length <= 100,
    'Select at least one batch (up to 100).',
  );
  check(
    batchIds.every((id) => inScope(auth, 'examBatches', id)),
    'Batch outside your assignment.',
    403,
  );
  check(
    (await batches.countDocuments({ _id: { $in: batchIds.map(objectId) } })) === batchIds.length,
    'Check the selected batches.',
  );
  check(
    Array.isArray(sections) &&
      sections.length &&
      sections.length <= 20 &&
      sections.every((s) => Array.isArray(s?.items) && s.items.length),
    'Add questions to each section (up to 20 sections).',
  );
  const all = items(body);
  check(all.length <= 200, 'Use at most 200 questions.');
  const ids = all.map((i) => objectId(i?.id));
  const rows = await questions
    .find(
      { _id: { $in: ids }, status: 'Approved' },
      { projection: { history: 1, subjectId: 1, batchId: 1, type: 1, code: 1 } },
    )
    .toArray();
  const lookup = new Map(rows.map((q) => [String(q._id), q]));
  check(lookup.size === ids.length, 'Use each approved question once. Refresh any outdated selection.');
  let total = 0;
  const normalized = sections.map((s) => {
    const marks = integer(s.marks, 1, 100),
      penalty = integer(s.penalty, 0, 100);
    if (s.target !== undefined) {
      integer(s.target, 1, 200);
      check(
        s.target === s.items.length,
        'Fill each preset section to its target or convert to custom sections.',
      );
      check(
        ['Integer', 'MCQ'].includes(s.questionType) &&
          Array.isArray(s.subjectIds) &&
          s.subjectIds.length > 0 &&
          s.subjectIds.length <= 100,
        'Check preset subject and type.',
      );
      for (const id of s.subjectIds) {
        objectId(id);
        check(inScope(auth, 'examSubjects', id), 'Subject outside assignment.', 403);
      }
    }
    total += marks * s.items.length;
    return {
      name: text(s.name, 70),
      ...(s.target ? { target: s.target, questionType: s.questionType, subjectIds: s.subjectIds } : {}),
      marks,
      penalty,
      items: s.items.map((i) => {
        const q = lookup.get(i.id);
        check(q && q.history.length === i.version, 'A question changed. Remove and reselect it.', 409);
        check(
          inScope(auth, 'examSubjects', q.subjectId) && inScope(auth, 'examBatches', q.batchId || '*'),
          'Question outside your assignment.',
          403,
        );
        check(
          !q.batchId || (batchIds.length === 1 && batchIds[0] === q.batchId),
          'Batch-specific questions can only be used with their own batch. Use shared questions for multiple batches.',
        );
        if (s.target)
          check(
            q.type === s.questionType && s.subjectIds.includes(q.subjectId),
            'Wrong question type or subject in preset section.',
          );
        return { id: i.id, version: i.version, versionId: q.history.at(-1), code: q.code, type: q.type };
      }),
    };
  });
  check(
    new Set(normalized.map((s) => s.name.toLowerCase())).size === normalized.length,
    'Use distinct section names.',
  );
  return {
    title,
    instructions,
    batchIds,
    sections: normalized,
    total,
    count: ids.length,
    duration: integer(body.duration, 1, 360),
    fullscreen: body.fullscreen !== false,
    shuffle: body.shuffle === true,
    subjectIds: [...new Set(rows.map((q) => q.subjectId))],
    shared: rows.some((q) => !q.batchId),
  };
}
export function brief(p) {
  const { _id, title, instructions, startAt, endAt, duration, total, count, fullscreen, shuffle } = p;
  return {
    _id,
    title,
    instructions,
    startAt,
    lastStartAt: p.lastStartAt,
    pauseLimitMs: p.pauseLimitMs,
    endAt,
    duration,
    total,
    count,
    fullscreen,
    shuffle,
    status: phase(p),
  };
}
// Explicit allowlist. Never expose keys, sources, solutions or their diagrams.
export async function material(p, versions) {
  const keys = items(p).map((i) => i.versionId);
  const docs = await versions
    .find(
      { _id: { $in: keys } },
      { projection: { 'content.prompt': 1, 'content.options': 1, 'content.images': 1 } },
    )
    .toArray();
  const map = new Map(docs.map((d) => [String(d._id), d.content]));
  return p.sections.map(({ name, marks, penalty, items }) => ({
    name,
    marks,
    penalty,
    items: items.map(({ type, versionId }) => {
      const v = map.get(String(versionId));
      check(v, 'Paper version unavailable.', 409);
      return {
        type,
        prompt: v.prompt,
        options: v.options,
        slots: Object.keys(v.images).filter((s) => /^(prompt|[0-3])$/.test(s)),
      };
    }),
  }));
}
