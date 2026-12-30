import { objectId } from '../db/records.js';
import { check } from '../validation/fields.js';
import { inScope } from './config.js';

export function registerSelection(route, { questions, batches }) {
  route('post', '/selection', 'buildPaper', async ({ auth, body }, res) => {
    const { batchIds, exclude = [], groups } = body;
    check(
      Array.isArray(batchIds) && batchIds.length > 0 && batchIds.length <= 100,
      'Select batches first.',
    );
    check(
      batchIds.every((id) => inScope(auth, 'examBatches', id)),
      'Batch outside assignment.',
      403,
    );
    check(
      (await batches.countDocuments({ _id: { $in: batchIds.map(objectId) } })) === batchIds.length,
      'Check batches.',
    );
    check(
      Array.isArray(groups) &&
        groups.length > 0 &&
        groups.length <= 20 &&
        Array.isArray(exclude) &&
        exclude.length <= 200,
      'Invalid selection.',
    );
    const used = exclude.map(objectId);
    const allowed = inScope(auth, 'examBatches', '*') ? [''] : [];
    if (batchIds.length === 1) allowed.push(batchIds[0]);
    const selections = [];
    for (const g of groups) {
      check(
        Array.isArray(g?.subjectIds) && g.subjectIds.length > 0 && g.subjectIds.length <= 100,
        'Choose a subject for each group.',
      );
      for (const id of g.subjectIds) {
        objectId(id);
        check(inScope(auth, 'examSubjects', id), 'Subject outside assignment.', 403);
      }
      check(
        ['MCQ', 'Integer'].includes(g.type) &&
          Number.isInteger(g.count) &&
          g.count > 0 &&
          g.count <= 200 - used.length,
        'Check question type and count.',
      );
      const match = {
        _id: { $nin: used },
        batchId: { $in: allowed },
        status: 'Approved',
        type: g.type,
        subjectId: { $in: g.subjectIds },
      };
      for (const field of ['chapterId', 'difficulty'])
        if (g[field]) {
          check(typeof g[field] === 'string', 'Invalid selection filter.');
          match[field] = g[field];
        }
      const rows = await questions
        .aggregate([
          { $match: match },
          { $project: { code: 1, subjectId: 1, type: 1, version: { $size: '$history' } } },
          { $sample: { size: g.count } },
        ])
        .toArray();
      used.push(...rows.map((q) => q._id));
      selections.push(rows.map(({ _id, ...q }) => ({ ...q, id: _id })));
    }
    res.json({ selections });
  });
}
