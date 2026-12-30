import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { preview } from '../question-bank/preview.js';

export function correctionPanel(host, data, release, save, run) {
  if (!data) return;
  const { keys, log } = data;
  const answer = (q, value) => (q.type === 'MCQ' ? 'ABCD'[Number(value)] : esc(value));
  host.innerHTML = `<details class="result-block"><summary>Answer key and regrading</summary>
 <p>Changes affect this paper only. Regrading recalculates all batches and keeps results private until published again.</p>
 ${
   release === 'hidden'
     ? `<label class="field">Question in paper order<select data-key-index>
 <option value="">Select a question</option>
 ${keys.map((q, i) => `<option value="${i}">Q${i + 1} · ${esc(q.code)} · ${q.type} · ${answer(q, q.answer)}${q.changed ? ' (updated)' : ''}</option>`).join('')}</select></label>
 <div data-key-editor></div>`
     : '<p>Hide results to edit the answer key.</p>'
 }
 ${log.length ? '<h3>Key changes</h3>' : ''}
 ${log
   .slice()
   .reverse()
   .map(
     (e) =>
       `<p>Q${e.index + 1} · ${answer(keys[e.index], e.before)} → ${answer(keys[e.index], e.after)} · ${esc(e.by)} · ${new Date(e.at).toLocaleString('en-IN')}</p>`,
   )
   .join('')}
 </details>`;
  const field = host.querySelector('[data-key-index]');
  if (!field) return;
  const area = host.querySelector('[data-key-editor]');
  field.onchange = () => {
    area.replaceChildren();
    if (!field.value) return;
    const index = Number(field.value),
      q = keys[index];
    run(async () => {
      field.disabled = true;
      try {
        const { content } = await api('/exams/questions/' + q.id + '?version=' + q.version);
        const urls = Object.fromEntries(
          Object.keys(content.images)
            .filter((k) => k !== 'solution')
            .map((k) => [k, '/api/exams/questions/' + q.id + '/images/' + k + '?version=' + q.version]),
        );
        area.innerHTML =
          preview({ ...content, answer: undefined }, urls) +
          `<p>Current answer · <b>${answer(q, q.answer)}</b></p>
       <label class="field">Correct answer ${q.type === 'MCQ' ? `<select data-key-answer>${Array.from('ABCD', (letter, i) => `<option value="${i}" ${String(i) === q.answer ? 'selected' : ''}>${letter}</option>`).join('')}</select>` : `<input data-key-answer maxlength="13" value="${esc(q.answer)}">`}</label>
       <label class="field">Replacement explanation (optional)<textarea rows="3" maxlength="1500" data-key-solution></textarea></label>
       <p>The previous solution and solution diagram will be hidden for a changed answer. Restoring the original answer restores both.</p>
       <div class="actions"><button type="button" class="button primary" data-correct>Apply and regrade</button>
       ${q.changed ? '<button type="button" class="button" data-restore-key>Restore original key</button>' : ''}</div>`;
        function apply(restore) {
          const value = area.querySelector('[data-key-answer]').value.trim();
          if (
            !confirm(
              (restore
                ? 'Restore the original key'
                : 'Set answer to ' + (q.type === 'MCQ' ? 'ABCD'[value] : value)) +
                ' for Q' +
                (index + 1) +
                ' and regrade all attempts?',
            )
          )
            return;
          run(() =>
            save({
              index,
              restore,
              answer: value,
              solution: area.querySelector('[data-key-solution]').value.trim(),
            }),
          );
        }
        area.querySelector('[data-correct]').onclick = () => apply(false);
        if (q.changed) area.querySelector('[data-restore-key]').onclick = () => apply(true);
      } finally {
        field.disabled = false;
      }
    });
  };
}
