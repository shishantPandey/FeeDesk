import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { preview } from '../question-bank/preview.js';

const names = { C: 'Correct', W: 'Incorrect', B: 'Unanswered' };
export async function review(host, path) {
  const { questions } = await api(path + '/review');
  host.innerHTML = `<h3>Review answers</h3><label class="field">Show<select data-verdict>
 <option value="">All questions</option><option value="W">Incorrect</option><option value="B">Unanswered</option>
 <option value="C">Correct</option><option value="marked">Marked for review</option></select></label><div data-review-list></div>`;
  const list = host.querySelector('[data-review-list]');
  function draw(filter) {
    list.innerHTML =
      questions
        .map((q, i) => {
          if (filter && !(filter === 'marked' ? q.marked : q.verdict === filter)) return '';
          return `<details class="result-block"><summary>Q${i + 1} · ${names[q.verdict]} · ${q.score > 0 ? '+' : ''}${q.score} marks ${q.marked ? '· Marked' : ''}</summary><div data-item="${i}"></div></details>`;
        })
        .join('') || '<p>No questions match.</p>';
    for (const node of list.querySelectorAll('[data-item]')) {
      node.parentElement.ontoggle = () => {
        if (!node.parentElement.open || node.childElementCount) return;
        const q = questions[node.dataset.item];
        const label = q.chosen === '' ? 'Unanswered' : q.type === 'MCQ' ? 'ABCD'[q.chosen] : q.chosen;
        const urls = Object.fromEntries(
          q.slots.map((slot) => [slot, '/api' + path + '/images/' + q.index + '/' + slot]),
        );
        node.innerHTML =
          `<p>${esc([q.section, q.subject, q.chapter, q.topic].filter(Boolean).join(' · '))}</p>${q.spent === undefined ? '' : '<p>Estimated time · ' + q.spent + ' seconds</p>'}${q.corrected ? '<p>Updated answer key</p>' : ''}<b>Your answer · ${esc(label)}</b>` +
          preview(q, urls);
      };
    }
  }
  host.querySelector('[data-verdict]').onchange = (e) => draw(e.target.value);
  draw('');
}
