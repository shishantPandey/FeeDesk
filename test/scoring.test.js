import assert from 'node:assert/strict';
import test from 'node:test';
import { grade, analysis, rankResults } from '../server/exams/scoring.js';

test('blanks score zero, marked answers count, integers normalize, and marks use the section rules', () => {
  const a = {
    type: 'Integer',
    answer: '0',
    marks: 5,
    penalty: 2,
    subjectId: 'math',
    subject: 'Math',
    section: 'A',
  };
  const b = { ...a, type: 'MCQ', answer: '0', marks: 3, penalty: 1, subjectId: 'chem', section: 'B' };
  const key = [a, a, b, b, b];
  const score = grade(key, [
    { answer: '-00', marked: true },
    { answer: '' },
    { answer: '0' },
    { answer: '1' },
    { answer: '', marked: true },
  ]);
  assert.deepEqual(score, { score: 7, correct: 2, wrong: 1, blank: 2, verdicts: 'CBCWB' });
  const stats = analysis(key, [score]);
  assert.deepEqual(
    stats.sections.map((x) => x.score),
    [5, 2],
  );
  assert.equal(stats.subjects[0].total, 10);
  assert.equal(grade([a], [{ answer: '9' }]).score, -2);
});

test('ties, negative scores, percentiles and batch ranks use participants only', () => {
  const rows = [
    { score: -4, batchId: 'a' },
    { score: 3, batchId: 'b' },
    { score: 3, batchId: 'a' },
    { score: 10, batchId: 'b' },
  ];
  rankResults(rows);
  assert.deepEqual(
    rows.map((r) => r.overallRank),
    [1, 2, 2, 4],
  );
  assert.deepEqual(
    rows.map((r) => r.percentile),
    [100, 75, 75, 25],
  );
  assert.deepEqual(
    rows.map((r) => r.batchRank),
    [1, 2, 1, 2],
  );
  assert.equal(rows[3].batchAverage, -0.5);
  assert.equal(rows[0].overallAverage, 3);
  rankResults([]);
});

test('75-question paper produces consistent totals across 1,000 attempts and 10 batches', (t) => {
  const started = performance.now();
  const key = Array.from({ length: 75 }, (_, i) => ({
    answer: '0',
    type: i % 25 < 20 ? 'MCQ' : 'Integer',
    marks: 4,
    penalty: 1,
    subjectId: Math.floor(i / 25),
    section: Math.floor(i / 25) + '-' + (i % 25 < 20 ? 'A' : 'B'),
    chapterId: i % 15,
  }));
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    ...grade(
      key,
      key.map((_, j) => ({ answer: String((j + i) % 2) })),
    ),
    batchId: i % 10,
  }));
  rankResults(rows);
  const data = analysis(key, rows);
  assert.equal(rows[0].score, 115);
  assert.equal(rows.at(-1).score, 110);
  assert.equal(rows[500].overallRank, 501);
  assert.equal(rows[500].batchRank, 1);
  assert.equal(rows[0].batchSize, 100);
  assert.equal(rows[0].overallAverage, 112.5);
  assert.equal(data.subjects.length, 3);
  assert.equal(data.sections.length, 6);
  assert.ok(data.questions.every((q) => q.correct === 500 && q.wrong === 500));
  t.diagnostic(
    'Scoring, ranking and analysis took ' + Math.round(performance.now() - started) + ' ms in memory',
  );
});
