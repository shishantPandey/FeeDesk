import { api } from '../core/api.js';
import { can } from '../core/permissions.js';
import { esc } from '../core/format.js';
import { label } from '../question-bank/ui.js';
import { preview } from '../question-bank/preview.js';
import { releaseText } from '../results/display.js';
import { staffResults } from '../results/staff.js';
import { monitor as monitorAttempts } from './monitor.js';
import { builder } from './builder.js';

const base = '/exams/papers';
export const when = (t) =>
  t ? new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
export const button = (action, title, id = '', style = '') =>
  `<button type="button" class="button ${style}" data-paper="${action}" data-id="${esc(id)}">${esc(title)}</button>`;

export async function papers(host, c, run, resultsOnly = false) {
  host.innerHTML = '<div data-papers></div>';
  const root = host.firstElementChild;
  let current;
  const info = (
    p,
  ) => `<div class="exam-row"><h2>${esc(p.title)}</h2><b class="paper-status">${esc(p.status)}</b></div>
 <p>${p.count} questions · ${p.total} marks · ${p.duration} minutes · ${esc(p.batchIds.map((id) => label(c.batches, id)).join(', '))}</p>
 ${p.startAt ? (p.lastStartAt ? `<p>Start window · ${when(p.startAt)} – ${when(p.lastStartAt)} · ${p.duration} minutes per student</p>` : `<p>Fixed sitting · ${when(p.startAt)} – ${when(p.endAt)}</p>`) : ''}`;
  async function list() {
    const data = await api(base);
    const papers = data.papers.filter((p) => !resultsOnly || p.status === 'Closed');
    root.innerHTML = `<section class="panel exam-box"><div class="exam-row"><h2>${resultsOnly ? 'Closed exams · Results' : 'Exam papers'}</h2><div class="actions">
   ${button('list', 'Refresh')}${!resultsOnly && can('buildPaper') ? button('new', 'Create paper', '', 'primary') : ''}</div></div>
   ${papers.map((p) => `<article class="exam-card">${info(p)}${button('open', 'Open paper', p._id)} ${p.status === 'Closed' && can('viewResults') ? button('results', 'Results · ' + releaseText[p.release], p._id, 'primary') : ''}</article>`).join('') || '<p>No papers available in your assigned subjects and batches.</p>'}</section>`;
  }
  async function open(id, monitor = false) {
    const p = await api(base + '/' + id);
    current = p;
    const draft = p.status === 'Draft',
      scheduled = p.status === 'Scheduled';
    root.innerHTML = `<section class="panel exam-box">${info(p)}
   <div class="actions">${button('list', 'All papers')}${button('open', 'Refresh', id)}
   ${draft && can('buildPaper') ? button('edit', 'Edit draft') : ''}
   ${scheduled && can('startPaper') ? button('start', 'Start now', '', 'primary') : ''}
   ${scheduled && can('schedulePaper') ? button('unschedule', 'Return to draft') : ''}
   ${!['Closed', 'Cancelled'].includes(p.status) && can('cancelPaper') ? button('cancel', 'Cancel exam', '', 'danger') : ''}
   ${p.status === 'Closed' && can('viewResults') ? button('results', 'Results', id, 'primary') : ''}
   ${!draft && can('monitorPaper') ? button('monitor', 'Monitor', id) : ''}</div>
   ${
     draft && (can('schedulePaper') || can('startPaper'))
       ? `<section class="exam-card">
    <h3>When can students start?</h3>
    <p>Local time (${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}). Students may enter through the last minute shown. Each gets ${p.duration} minutes from entry.</p>
    <div class="exam-grid">
    ${can('schedulePaper') ? '<label class="field">Opens at<input type="datetime-local" name="startAt"></label>' : ''}
    <label class="field">Last start<input type="datetime-local" name="lastStartAt"></label>
    </div>
    <div class="actions">${can('schedulePaper') ? button('schedule', 'Schedule', '', 'primary') : ''} ${can('startPaper') ? button('start', 'Start now') : ''}</div>
    ${can('startPaper') ? '<p>Start now uses the last start above. Leave it empty for a ' + p.duration + '-minute entry window.</p>' : ''}
    </section>`
       : ''
   }
   <p>${p.fullscreen ? 'Fullscreen required' : 'Fullscreen optional'} · ${p.shuffle ? 'Shuffled within sections' : 'Fixed order'}</p>
   <p class="exam-text">${esc(p.instructions)}</p>
   <div data-monitor></div>
   ${p.sections
     .map(
       (
         s,
       ) => `<details class="exam-card"><summary>${esc(s.name)} · ${s.count} questions · +${s.marks} / −${s.penalty}</summary>
   ${s.items?.map((i, n) => `<div class="exam-row" data-marks="${s.marks}" data-penalty="${s.penalty}"><span>${n + 1}. ${i.code} · v${i.version} · ${i.type}</span>${button('preview', 'Preview', i.id + '?version=' + i.version, 'small')}</div><div></div>`).join('') || ''}</details>`,
     )
     .join('')}
   <h3>Activity</h3>${p.events
     .slice()
     .reverse()
     .map((e) => `<p>${when(e.at)} · ${esc(e.by)} · ${esc(e.action)}</p>`)
     .join('')}</section>`;
    const opening = root.querySelector('[name=startAt]'),
      last = root.querySelector('[name=lastStartAt]');
    if (opening && last)
      opening.onchange = () => {
        if (!opening.value || last.value) return;
        const end = new Date(+new Date(opening.value) + p.duration * 60000);
        last.value = new Date(+end - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      };
    if (monitor) await monitorAttempts(root.querySelector('[data-monitor]'), p, c, when, run);
  }
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-paper]');
    if (!el) return;
    const { paper: action, id } = el.dataset;
    run(async () => {
      if (action === 'preview') {
        const target = el.parentElement.nextElementSibling;
        if (target.innerHTML) {
          target.innerHTML = '';
          return;
        }
        const q = await api('/exams/questions/' + id);

        const { answer, solution, ...v } = q.content;
        const { marks, penalty } = el.parentElement.dataset;
        if (marks) Object.assign(v, { marks, penalty });
        target.innerHTML = preview(
          v,
          Object.fromEntries(
            Object.keys(v.images)
              .filter((k) => k !== 'solution')
              .map((k) => [
                k,
                '/api/exams/questions/' + q._id + '/images/' + k + '?version=' + q.selected,
              ]),
          ),
        );
        return;
      }
      if (action === 'results') {
        await staffResults(root, c, id, run);
        root.scrollIntoView({ block: 'start' });
        return;
      }
      if (action === 'list') {
        if (root.querySelector('.paper-builder') && !confirm('Discard this draft edit?')) return;
        await list();
      } else if (action === 'new' || action === 'edit')
        builder(root, c, action === 'edit' ? current : null, run, open);
      else if (action === 'open' || action === 'monitor') await open(id, action === 'monitor');
      else {
        const body = { action, rev: current.rev };
        const lastField = root.querySelector('[name=lastStartAt]');
        if ((action === 'start' || action === 'schedule') && lastField?.value) {
          const last = new Date(lastField.value);
          last.setSeconds(59, 999);
          if (!(last > Date.now())) throw Error('Choose a future last start time.');
          body.lastStartAt = last.toISOString();
        }
        if (action === 'schedule') {
          const start = new Date(root.querySelector('[name=startAt]').value);
          if (!(start > Date.now())) throw Error('Choose a future date and time.');
          if (!body.lastStartAt || Date.parse(body.lastStartAt) <= +start)
            throw Error('Set the last start after the opening time.');
          body.startAt = start.toISOString();
        }
        if (
          !confirm(
            el.textContent +
              ' · ' +
              current.title +
              '?' +
              (action === 'cancel' ? ' This stops access for all assigned students.' : ''),
          )
        )
          return;
        await api(base + '/' + current._id + '/control', 'POST', body);
        await open(current._id);
      }
      root.scrollIntoView({ block: 'start' });
    });
  });
  await list();
}
