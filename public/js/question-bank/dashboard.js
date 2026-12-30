import { api } from '../core/api.js';
import { can, isAdmin } from '../core/permissions.js';
import { state } from '../core/state.js';
import { esc } from '../core/format.js';
import { notify } from '../ui/dialogs.js';
import { btn, select, subjects, chapters, batches, metadata } from './ui.js';
import { catalogForm, syllabus } from './catalog.js';
import { detail, math } from './preview.js';
import { papers } from '../papers/manage.js';
import { editor } from './editor.js';

const get = (path, method, data) => api('/exams' + path, method, data);
export async function mount(root) {
  let c,
    q,
    seq = 0,
    page = 1,
    busy = false,
    timer;
  const filters = {};
  const bank = can('viewQuestions');
  root.innerHTML = `<div class="exam-row"><h1>Examinations</h1><div class="actions">
 ${btn('Exam papers', 'papers')} ${can('viewResults') ? btn('Results', 'results') : ''} ${bank ? btn('Question bank', 'bank') : ''}${btn('Syllabus', 'syllabus')}
 ${can('createQuestion') ? btn('+ Add question', 'new', '', 'primary') : ''}</div></div>
 <div data-error hidden class="error-box" role="alert"></div><div data-work>Loading…</div>`;
  const host = root.querySelector('[data-work]'),
    error = root.querySelector('[data-error]');
  function fail(e) {
    error.textContent = e.message;
    error.hidden = false;
    error.scrollIntoView({ block: 'nearest' });
  }
  async function catalog() {
    c = await get('/catalog');
    if (root.isConnected && isAdmin()) state.data.examSubjects = c.subjects;
  }
  async function list() {
    const token = ++seq;
    const data = await get('/questions?' + new URLSearchParams({ ...filters, page }));
    if (token !== seq || !root.isConnected) return;
    const { total, rows, counts, pages } = data;
    page = data.page;
    const count = Object.values(counts).reduce((a, b) => a + b, 0);
    host.querySelector('[data-counts]').innerHTML = [
      ['All questions', count],
      ['Draft', counts.Draft],
      ['Pending review', counts.Pending],
      ['Approved', counts.Approved],
    ]
      .map(([name, n]) => `<div class="panel"><span>${name}</span><strong>${n || 0}</strong></div>`)
      .join('');
    host.querySelector('[data-list]').innerHTML =
      `<div class="exam-row"><h2>Question bank · ${total}</h2>${btn('Clear filters', 'clear', '', 'small')}</div>` +
      rows
        .map(
          (r) => `<article class="exam-card">
    <div class="exam-row"><b>${r.code} · v${r.version}</b><span class="status ${r.status === 'Approved' ? 'active' : ''}">${r.status}</span></div>
    <div class="exam-text">${math(r.prompt)}</div>
    <small>${metadata(c, r)} · ${esc(r.creator)}</small>
    <div class="actions">${btn('Preview', 'view', r._id, 'small')}${r.access.edit ? btn('Edit', 'edit', r._id, 'small') : ''}${r.access.review ? btn('Review', 'view', r._id, 'small primary') : ''}</div>
    </article>`,
        )
        .join('') +
      (rows.length
        ? ''
        : '<p>No questions here yet. Check your filters, syllabus and assigned subjects.</p>') +
      (pages > 1
        ? `<div class="pager">${page > 1 ? btn('Previous', 'page', page - 1) : ''} Page ${page} of ${pages} ${page < pages ? btn('Next', 'page', page + 1) : ''}</div>`
        : '');
  }
  function showBank() {
    q = null;
    host.innerHTML = `<div class="profile-metrics" data-counts></div>
   <section class="panel exam-box"><form class="exam-filters" id="bank-filters">
   <label class="field"><span>Search</span><input name="search" type="search" maxlength="100" value="${esc(filters.search)}" placeholder="Question, code, tag or author"></label>
   ${select('subjectId', 'Subject', subjects(c), filters.subjectId, 'All subjects')}
   ${select('chapterId', 'Chapter', chapters(c, filters.subjectId), filters.chapterId, 'All chapters')}
   ${select('batchId', 'Batch', batches(c, filters.subjectId), filters.batchId, 'All batches')}
   ${select('type', 'Type', c.settings.types, filters.type, 'All types')}
   ${select('difficulty', 'Difficulty', c.settings.difficulties, filters.difficulty, 'All levels')}
   ${select('status', 'Status', c.settings.statuses, filters.status, 'All statuses')}
   ${select('mine', 'Author', [['yes', 'My questions']], filters.mine, 'Everyone')}
   </form><div data-list>Loading questions…</div></section>`;
    return list();
  }
  async function show(id, version) {
    q = await get('/questions/' + id + (version ? '?version=' + version : ''));
    host.innerHTML = detail(q);
  }
  async function run(task) {
    if (busy) return;
    clearTimeout(timer);
    ++seq;
    busy = true;
    error.hidden = true;
    try {
      await task();
    } catch (e) {
      fail(e);
    } finally {
      busy = false;
    }
  }
  root.addEventListener('input', (e) => {
    if (e.target.name !== 'search') return;
    filters.search = e.target.value.trim();
    page = 1;
    clearTimeout(timer);
    timer = setTimeout(() => list().catch(fail), 280);
  });
  root.addEventListener('change', (e) => {
    const { name, value } = e.target;
    if (name === 'version') return run(() => show(q._id, value));
    if (e.target.form?.id !== 'bank-filters' || name === 'search') return;
    filters[name] = value;
    page = 1;
    if (name === 'subjectId') {
      filters.chapterId = filters.batchId = '';
      showBank().catch(fail);
    } else list().catch(fail);
  });
  root.addEventListener('click', (e) => {
    const button = e.target.closest('[data-q]');
    if (!button) return;
    const { q: action, id } = button.dataset;
    run(async () => {
      if (host.querySelector('.exam-compose,.paper-builder') && !confirm('Discard unsaved changes?'))
        return;
      if (action === 'papers' || action === 'results') await papers(host, c, run, action === 'results');
      else if (action === 'syllabus') host.innerHTML = syllabus(c);
      else if (action === 'chapter' || action === 'subject') host.innerHTML = catalogForm(c, action, id);
      else if (action === 'page') {
        page = Number(id);
        await list();
      } else if (action === 'bank' || action === 'clear') {
        if (action === 'clear') {
          for (const k in filters) delete filters[k];
          page = 1;
        }
        await showBank();
      } else if (action === 'view') await show(id);
      else if (['new', 'edit', 'duplicate'].includes(action)) {
        if (!c.allBatches && !c.batches.length)
          throw Error('Ask the administrator to assign a batch first.');
        if (!c.chapters.length) {
          host.innerHTML = syllabus(c);
          throw Error('Add a subject and chapter first, or ask the administrator for access.');
        }
        if (action === 'edit') q = await get('/questions/' + id);
        if (action === 'new') q = null;
        editor(host, c, q, action === 'duplicate');
      } else {
        let note = '';
        if (action === 'return') {
          note = prompt('What should the author change?');
          if (!note) return;
        } else if (!confirm(button.textContent + ' · ' + q.code + '?')) return;
        await get('/questions/' + id + '/status', 'POST', { action, rev: q.rev, note });
        await show(id);
      }
      root.scrollIntoView({ block: 'start' });
    });
  });
  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.closest('[data-papers]')) return;
    if (form.id === 'bank-filters') return;
    const review = e.submitter?.value === 'review';
    run(async () => {
      if (form.dataset.catalog) {
        const body = Object.fromEntries(new FormData(form));
        body.kind = form.dataset.catalog;
        body.id = form.dataset.id;
        if (body.kind === 'subject') body.classNo = Number(body.classNo);
        else body.subjectId = form.elements.subjectId.value;
        await get('/catalog', 'POST', body);
        await catalog();
        host.innerHTML = syllabus(c);
        notify('Syllabus saved.');
      } else {
        const id = form.questionId;
        const saved = await get(
          '/questions' + (id ? '/' + id : ''),
          id ? 'PUT' : 'POST',
          await form.payload(),
        );
        if (review) {
          try {
            await get('/questions/' + saved.id + '/status', 'POST', {
              action: 'submit',
              rev: saved.rev,
            });
          } catch (err) {
            await show(saved.id);
            throw err;
          }
        }
        await show(saved.id);
        notify(review ? 'Submitted for review.' : 'Draft saved.');
      }
      root.scrollIntoView({ block: 'start' });
    });
  });
  await run(async () => {
    await catalog();
    if (bank) await showBank();
    else await papers(host, c, run);
  });
}
