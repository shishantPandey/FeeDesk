import { check } from '../validation/fields.js';
import { items } from './papers.js';

// Marks come from the paper. Keys and syllabus labels come from the pinned version.
export async function gradingKey(p, versions) {
  const docs = await versions
    .find(
      { _id: { $in: items(p).map((i) => i.versionId) } },
      {
        projection: {
          'content.answer': 1,
          'content.subject': 1,
          'content.subjectId': 1,
          'content.chapterId': 1,
          'content.chapter': 1,
          'content.classNo': 1,
          'content.topic': 1,
          'content.difficulty': 1,
        },
      },
    )
    .toArray();
  const key = new Map(docs.map((v) => [String(v._id), v.content]));
  return p.sections.flatMap((s) =>
    s.items.map((item) => {
      const v = key.get(String(item.versionId));
      check(
        typeof v?.answer === 'string',
        'Missing question version. Results could not be calculated.',
        409,
      );
      return {
        ...v,
        answer: p.corrections?.[item.id]?.answer ?? v.answer,
        type: item.type,
        code: item.code,
        section: s.name,
        marks: s.marks,
        penalty: s.penalty,
      };
    }),
  );
}

export const outcome = (q, value) =>
  value === ''
    ? 'B'
    : (q.type === 'Integer' ? Number(value) === Number(q.answer) : value === q.answer)
      ? 'C'
      : 'W';
export const points = (q, v) => (v === 'C' ? q.marks : v === 'W' ? -q.penalty : 0);
export const round = (n) => Math.round(n * 100) / 100;
const empty = () => ({ score: 0, correct: 0, wrong: 0, blank: 0 });
function add(row, q, v) {
  row.score += points(q, v);
  row[v === 'C' ? 'correct' : v === 'W' ? 'wrong' : 'blank']++;
}
export function grade(key, responses) {
  check(responses.length === key.length, 'Incomplete response record.', 409);
  const result = empty();
  result.verdicts = key
    .map((q, i) => {
      const v = outcome(q, responses[i].answer);
      add(result, q, v);
      return v;
    })
    .join('');
  return result;
}

// Equal scores share the same competition rank. Percentile includes all ties.
function rank(group, prefix) {
  group.sort((a, b) => b.score - a.score);
  const average = round(group.reduce((sum, x) => sum + x.score, 0) / group.length);
  for (let i = 0; i < group.length; i++) {
    const row = group[i];
    row[prefix + 'Rank'] = i && row.score === group[i - 1].score ? group[i - 1][prefix + 'Rank'] : i + 1;
    row[prefix + 'Size'] = group.length;
    row[prefix + 'Average'] = average;
    if (prefix === 'overall')
      row.percentile = round((100 * (group.length - row.overallRank + 1)) / group.length);
  }
}
export function rankResults(rows) {
  if (!rows.length) return;
  rank(rows, 'overall');
  const batches = new Map();
  for (const r of rows) {
    if (!batches.has(r.batchId)) batches.set(r.batchId, []);
    batches.get(r.batchId).push(r);
  }
  for (const group of batches.values()) rank(group, 'batch');
}

export function analysis(key, results) {
  const sections = new Map(),
    subjects = new Map(),
    chapters = new Map();
  function group(map, id, name, q) {
    if (!map.has(id)) map.set(id, { name, ...empty(), total: 0 });
    const row = map.get(id);
    row.total += q.marks;
    return row;
  }
  const questions = key.map((q, i) => {
    const item = {
      number: i + 1,
      code: q.code,
      section: q.section,
      subject: q.subject,
      chapter: q.chapter,
      topic: q.topic,
      difficulty: q.difficulty,
      ...empty(),
    };
    const rows = [
      item,
      group(sections, q.section, q.section, q),
      group(subjects, q.subjectId, 'Class ' + q.classNo + ' · ' + q.subject, q),
      group(chapters, q.chapterId, q.subject + ' · ' + q.chapter, q),
    ];
    for (const r of results) for (const row of rows) add(row, q, r.verdicts[i]);
    return item;
  });
  const breakdown = (map) =>
    Array.from(map.values(), (r) => ({
      ...r,
      score: results.length ? round(r.score / results.length) : 0,
    }));
  return {
    sections: breakdown(sections),
    subjects: breakdown(subjects),
    chapters: breakdown(chapters),
    questions,
  };
}
