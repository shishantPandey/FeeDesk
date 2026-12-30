import { api } from '../core/api.js';
import { root } from '../core/dom.js';
import { esc } from '../core/format.js';
import { historyPanel } from '../results/history.js';
import { state } from '../core/state.js';

const date = (t) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export async function myTests(host) {
  host.innerHTML =
    '<div class="exam-row"><h2>My tests</h2><button class="button small" data-refresh>Refresh</button></div><div data-tests>Loading…</div>';
  const list = host.querySelector('[data-tests]');
  host.querySelector('[data-refresh]').onclick = () => myTests(host);
  try {
    const { papers } = await api('/exams/mine');
    list.innerHTML =
      papers
        .map(
          (p, i) => `<article class="exam-card"><h3>${esc(p.title)}</h3><b>${p.status}</b>
   <p>${p.lastStartAt ? 'Start window · ' : ''}${date(p.startAt)} – ${date(p.lastStartAt || p.endAt)}<br>${p.duration} minutes · ${p.count} questions · ${p.total} marks</p>
   ${p.deadline && ['In progress', 'Paused'].includes(p.status) ? '<p>Your current deadline · ' + date(p.deadline) + '</p>' : ''}
   ${
     ['Scheduled', 'Live', 'In progress', 'Paused'].includes(p.status)
       ? `<details><summary>Instructions</summary>
   <div class="exam-text">${esc(p.instructions)}</div>
   <p>${p.lastStartAt ? `Start through the last minute shown. Your ${p.duration}-minute timer starts when you enter. Resume in the same tab. If the connection fails, questions lock. After 15 seconds without a check-in, up to two interruptions can pause your timer for a combined ${p.pauseLimitMs / 1000} seconds. Leaving the test does not pause it.` : 'Everyone finishes at the same time. Late entry reduces your time.'} Answers save automatically, including answers marked for review. Check the save indicator before leaving.</p>
   <p>${p.fullscreen ? 'Fullscreen is required. ' : ''}Tab changes and lost focus are logged for staff review. Use one tab and a reliable connection.</p>
   ${p.status === 'Scheduled' ? '<p>Refresh at the start time to enter.</p>' : `<button class="button primary" data-enter="${i}">${p.status === 'Live' ? 'Start test' : 'Resume test'}</button><p role="alert"></p>`}</details>`
       : p.hasResult
         ? `<button class="button primary" data-open-result="${p._id}">View result</button>`
         : ['Submitted', 'Auto-submitted'].includes(p.status)
           ? '<p>Results pending</p>'
           : ''
   }</article>`,
        )
        .join('') || '<p>No tests assigned yet.</p>';
    list.onclick = async (e) => {
      const id = e.target.closest('[data-open-result]')?.dataset.openResult;
      if (id) return historyPanel(root.querySelector('[data-result-history]'), null, id);
      const btn = e.target.closest('[data-enter]');
      if (!btn || list.inert) return;
      const p = papers[btn.dataset.enter];
      list.inert = true;
      const user = state.data.user;
      try {
        if (p.fullscreen && !document.fullscreenElement) {
          if (!document.fullscreenEnabled)
            throw Error('Fullscreen is unavailable. Use a supported browser or contact your teacher.');
          await document.documentElement.requestFullscreen();
        }
        const { room } = await import('./room.js');
        const key = 'exam-' + p._id + '-' + user.username;
        const client =
          sessionStorage.getItem(key) ||
          Array.from(crypto.getRandomValues(new Uint8Array(18)), (n) =>
            n.toString(16).padStart(2, '0'),
          ).join('');
        sessionStorage.setItem(key, client);
        const data = await api('/exams/mine/' + p._id + '/enter', 'POST', {
          client,
          focused: !document.hidden && document.hasFocus(),
        });
        if (!host.isConnected || state.data?.user !== user) return;
        const wrapper = document.createElement('main');
        wrapper.className = 'cbt';
        root.replaceChildren(wrapper);
        room(wrapper, data, user);
      } catch (err) {
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        btn.nextElementSibling.textContent = err.message;
      } finally {
        list.inert = false;
      }
    };
  } catch (err) {
    list.textContent = err.message;
  }
}
