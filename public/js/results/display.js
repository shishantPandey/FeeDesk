import { esc } from '../core/format.js';

const format = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const num = (n) => format.format(n);
export const percent = (n, d) => (d ? num((100 * n) / d) + '%' : '—');
export const date = (t) =>
  new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const releaseText = {
  hidden: 'Private',
  scores: 'Scores published',
  review: 'Solutions published',
};
export const metrics = (rows) =>
  `<div class="result-metrics">${rows.map(([key, value, note]) => `<div><span>${esc(key)}</span><strong>${esc(value)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</div>`).join('')}</div>`;
export const outcomes = (r) =>
  `<div class="result-counts"><span>${r.correct} correct</span><span>${r.wrong} incorrect</span><span>${r.blank} blank</span></div>`;

export function breakdown(stats, group = false) {
  return [
    ['subjects', 'Subjects'],
    ['sections', 'Sections'],
    ['chapters', 'Chapters'],
  ]
    .map(
      ([key, title]) => `
 <details class="result-block" ${key === 'subjects' ? 'open' : ''}><summary>${title} · ${stats[key].length}</summary>
 ${group ? '<p>Mean score and total response counts for this group.</p>' : ''}
 ${stats[key]
   .map(
     (
       r,
     ) => `<div class="result-line"><div><b>${esc(r.name)}</b>${outcomes(r)}</div><div><strong>${num(r.score)} / ${r.total}</strong>
 <small>Accuracy ${percent(r.correct, r.correct + r.wrong)}</small></div></div>`,
   )
   .join('')}</details>`,
    )
    .join('');
}

export const summary = (p, r) =>
  metrics([
    ['Score', r.score + ' / ' + p.total, percent(r.score, p.total) + ' of marks'],
    ['Overall rank', r.overallRank + ' / ' + r.overallSize, 'Average ' + num(r.overallAverage)],
    ['Batch rank', r.batchRank + ' / ' + r.batchSize, 'Average ' + num(r.batchAverage)],
    ['Percentile', num(r.percentile), 'At or below this score'],
    ['Correct', r.correct, 'Accuracy ' + percent(r.correct, r.correct + r.wrong)],
    ['Incorrect', r.wrong, r.blank + ' unanswered'],
  ]);
