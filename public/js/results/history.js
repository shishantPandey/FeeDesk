import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { summary, metrics, breakdown, releaseText, date, percent, num } from './display.js';

function trend(rows) {
  if (rows.length < 2) return '';
  const recent = rows.slice(0, 6).reverse();
  const values = recent.map((r) => (100 * r.score) / r.total);
  const change = values.at(-1) - values.at(-2);
  return `<details class="result-block" open><summary>Recent progress · ${change > 0 ? '+' : ''}${num(change)} percentage points since previous test</summary>
 <p>Latest ${recent.length} tests, oldest first. Each bar shows the percentage of possible marks. Negative scores appear as numbers.</p>
 ${recent.map((r, i) => `<div class="result-progress"><span>${esc(r.title)}</span><meter min="0" max="100" value="${Math.max(0, values[i])}" aria-label="${esc(r.title)}"></meter><b>${num(values[i])}%</b></div>`).join('')}</details>`;
}
export async function historyPanel(host, studentId, focusId) {
  const staff = Boolean(studentId);
  const header = `<div class="result-head"><h2>${staff ? 'Examination results' : 'My results'}</h2><button class="button small" data-reload-results>Refresh</button></div>`;
  const version = (host.dataset.version = String(Number(host.dataset.version || 0) + 1));
  host.innerHTML = header + '<p>Loading results…</p>';
  const refresh = () => historyPanel(host, studentId);
  host.querySelector('[data-reload-results]').onclick = refresh;
  try {
    const { rows } = await api('/exams/results' + (staff ? '/student/' + studentId : ''));
    if (!host.isConnected || host.dataset.version !== version) return;
    const mean = rows.reduce((sum, r) => sum + r.score / r.total, 0) / rows.length;
    host.innerHTML =
      header +
      (rows.length
        ? metrics([
            ['Tests', rows.length],
            ['Mean percentage', percent(mean, 1)],
            ['Latest rank', rows[0].overallRank + ' / ' + rows[0].overallSize],
          ]) +
          trend(rows) +
          rows
            .map(
              (
                r,
                i,
              ) => `<details class="result-block"><summary>${esc(r.title)} · ${r.score} / ${r.total} · Rank ${r.overallRank}</summary>
    <p>${date(r.endAt)} · ${r.status} · ${releaseText[r.release]}</p>
    <div data-card="${i}"></div></details>`,
            )
            .join('')
        : `<p>${staff ? 'No calculated results in your assigned exams yet. Open Results for a closed paper to calculate scores.' : 'Published test scores will appear here.'}</p>`);
    host.querySelector('[data-reload-results]').onclick = refresh;
    let target = host;
    for (const card of host.querySelectorAll('[data-card]')) {
      const r = rows[card.dataset.card];
      card.parentElement.ontoggle = async () => {
        if (!card.parentElement.open || card.dataset.busy) return;
        card.dataset.busy = 'true';
        card.textContent = 'Loading report…';
        try {
          const path = staff
            ? '/exams/papers/' + r.id + '/results/student/' + studentId
            : '/exams/results/' + r.id;
          const data = await api(path);
          if (!card.isConnected) return;
          card.innerHTML =
            summary(data.paper, data.result) +
            breakdown(data) +
            (!staff && data.paper.release === 'review'
              ? '<button class="button primary" data-review>Review answers and solutions</button><div data-solutions></div>'
              : '');
          const btn = card.querySelector('[data-review]');
          if (btn)
            btn.onclick = async () => {
              btn.disabled = true;
              const area = card.querySelector('[data-solutions]');
              area.textContent = 'Loading questions…';
              try {
                const { review } = await import('./review.js');
                await review(area, path);
                btn.hidden = true;
              } catch (err) {
                area.textContent = err.message;
                btn.disabled = false;
              }
            };
        } catch (err) {
          card.textContent = err.message;
        } finally {
          delete card.dataset.busy;
        }
      };
      if (r.id === focusId) {
        target = card.parentElement;
        target.open = true;
      }
    }
    if (focusId) target.scrollIntoView({ block: 'start' });
  } catch (err) {
    if (host.dataset.version === version) host.querySelector('p').textContent = err.message;
  }
}
