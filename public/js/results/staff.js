import { correctionPanel } from './corrections.js';
import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { can } from '../core/permissions.js';
import { label } from '../question-bank/ui.js';
import { profilePath } from '../core/router.js';
import { metrics, percent, outcomes, breakdown, releaseText, num } from './display.js';

const choices = {
  hidden: 'Hide results',
  scores: 'Publish scores only',
  review: 'Publish scores and solutions',
};

function analysisTable(stats) {
  const questions = stats.questions.slice().sort((a, b) => a.correct - b.correct || a.number - b.number);
  return `<details class="result-block"><summary>Question analysis · ${questions.length}</summary>
 <p>Paper order numbers, sorted by fewest correct answers. Percentages include unanswered questions.</p>
 ${questions
   .map(
     (q) => `<div class="result-line"><div><b>Q${q.number} · ${esc(q.code)} · ${esc(q.section)}</b>
 <small>${esc([q.subject, q.chapter, q.topic, q.difficulty].filter(Boolean).join(' · '))}</small>
 ${outcomes(q)}</div><strong>${percent(q.correct, q.correct + q.wrong + q.blank)}</strong></div>`,
   )
   .join('')}</details>`;
}

export async function staffResults(root, c, id, run) {
  const path = '/exams/papers/' + id + '/results';
  const paper = await api('/exams/papers/' + id);
  let batchId = '',
    query = '',
    page = 1;
  const batch = (id) => label(c.batches, id);
  async function show() {
    const {
      ranking,
      stats,
      paper: p,
      rev,
      participants,
      corrections,
    } = await api(path, 'POST', { batchId });
    const n = ranking.length,
      avg = n ? num(batchId ? ranking[0].batchAverage : ranking[0].overallAverage) : '—';
    const row = ranking[0];
    root.innerHTML = `<section class="panel results">
   <div class="result-head"><h2>${esc(p.title)}</h2><button type="button" class="button" data-paper="list">Back to papers</button></div>
   <div class="result-release"><b>${releaseText[p.release]}</b>
   ${
     can('publishResults') && participants
       ? `<p>Changes apply to every participating batch. Scores include ranks and subject summaries. Solutions also reveal questions and answer keys.</p>
   <div class="actions">${Object.keys(choices)
     .filter((k) => k !== p.release && (k !== 'review' || can('viewAnswerKeys')))
     .map(
       (k) =>
         `<button type="button" class="button ${k === 'hidden' ? 'danger' : 'primary'}" data-release="${k}">${choices[k]}</button>`,
     )
     .join('')}</div>`
       : ''
   }</div>
   <div data-keys></div><div class="result-head"><label class="field">Batch<select data-result-batch><option value="">All participating batches</option>
   ${paper.batchIds.map((b) => `<option value="${b}" ${b === batchId ? 'selected' : ''}>${esc(batch(b))}</option>`).join('')}</select></label>
   <label class="field">Find a student<input type="search" data-result-search placeholder="Name, ID or roll number" value="${esc(query)}"></label></div>
   ${
     n
       ? metrics([
           ['Participants', n, 'Of ' + participants + ' overall'],
           ['Average score', avg, 'Out of ' + p.total],
           ['Highest', row.score, percent(row.score, p.total)],
           ['Lowest', ranking.at(-1).score, percent(ranking.at(-1).score, p.total)],
         ]) +
         `<h3>Ranking</h3><p>Equal scores share a rank. Only students who started are ranked. Search filters this list only.</p>
   <div data-ranking></div>${breakdown(stats, true)}${analysisTable(stats)}`
       : '<p>No attempts in this group.</p>'
   }
   <button type="button" class="button" data-paper="open" data-id="${id}">Paper and activity log</button></section>`;
    correctionPanel(
      root.querySelector('[data-keys]'),
      corrections,
      p.release,
      async (changes) => {
        await api(path + '/correct', 'POST', { rev, ...changes });
        await show();
      },
      run,
    );
    function table() {
      const target = root.querySelector('[data-ranking]');
      if (!target) return;
      const search = query.trim().toLowerCase();
      const rows = ranking.filter(
        (r) =>
          !search ||
          r.name.toLowerCase().includes(search) ||
          r.code.toLowerCase().includes(search) ||
          String(r.roll) === search,
      );
      const pages = Math.max(1, Math.ceil(rows.length / 20));
      page = Math.min(page, pages);
      target.innerHTML =
        rows
          .slice((page - 1) * 20, page * 20)
          .map(
            (r) => `<details class="rank-row"><summary>
     <b>#${r.overallRank}</b><span>${esc(r.name)}<small>${esc(batch(r.batchId))} · Roll ${esc(r.roll)} · ${esc(r.code)}</small></span>
     <strong>${r.score} / ${p.total}</strong></summary>
     ${outcomes(r)}<p>Batch rank ${r.batchRank} of ${r.batchSize} · Percentile ${num(r.percentile)} · Accuracy ${percent(r.correct, r.correct + r.wrong)}</p>
     <p>${r.status} · ${num(r.minutes)} min elapsed</p>
     ${r.studentId ? `<a data-route href="${profilePath(r.studentId)}">Student profile</a>` : ''}</details>`,
          )
          .join('') || '<p>No matching students.</p>';
      if (pages > 1) {
        target.insertAdjacentHTML(
          'beforeend',
          `<div class="result-head"><button class="button" data-step="-1" ${page === 1 ? 'disabled' : ''}>Previous</button>${page} / ${pages}<button class="button" data-step="1" ${page === pages ? 'disabled' : ''}>Next</button></div>`,
        );
        target.querySelectorAll('[data-step]').forEach(
          (btn) =>
            (btn.onclick = () => {
              page += Number(btn.dataset.step);
              table();
              target.scrollIntoView({ block: 'start' });
            }),
        );
      }
    }
    table();
    root.querySelector('[data-result-search]').oninput = (e) => {
      query = e.target.value;
      page = 1;
      table();
    };
    root.querySelector('[data-result-batch]').onchange = (e) => {
      const next = e.target.value;
      e.target.value = batchId;
      run(async () => {
        batchId = next;
        page = 1;
        await show();
      });
    };
    root.querySelectorAll('[data-release]').forEach(
      (btn) =>
        (btn.onclick = () =>
          run(async () => {
            const release = btn.dataset.release;
            if (
              !confirm(
                choices[release] +
                  ' for ' +
                  p.title +
                  ' across all assigned batches?' +
                  (release === 'review' ? ' Students will see correct answers and solutions.' : ''),
              )
            )
              return;
            await api(path + '/release', 'POST', { release, rev });
            await show();
          })),
    );
  }
  await show();
}
