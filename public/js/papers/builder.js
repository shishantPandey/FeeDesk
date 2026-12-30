import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { input, select, subjects, chapters, metadata } from '../question-bank/ui.js';
import { presets, applyPreset, fillSections } from './presets.js';
import { math } from '../question-bank/preview.js';

const control = (action, title, index = '', extra = '') =>
  `<button class="button small ${extra}" type="button" data-build="${action}" data-index="${index}">${title}</button>`;
const section = (n) => ({ name: 'Section ' + n, marks: 4, penalty: 1, items: [] });
export function builder(root, c, old, run, open) {
  const sections = old ? structuredClone(old.sections) : [section(1)];
  let active = 0,
    page = 1,
    rows = [],
    query = {},
    request = 0;
  root.innerHTML = `<form class="paper-builder panel exam-box">
 <div class="exam-row"><h2>${old ? 'Edit draft' : 'New exam paper'}</h2><button type="button" class="button" data-paper="list">Cancel</button></div>
 <div class="exam-grid">${input('title', 'Exam title', old?.title, 'required maxlength="120"')}
 ${input('duration', 'Duration (minutes)', old?.duration ?? 180, 'required type="number" min="1" max="360"')}</div>
 <label class="field">Instructions<textarea name="instructions" rows="3" maxlength="3000">${esc(old?.instructions)}</textarea></label>
 <h3>Assign batches</h3><div class="paper-ticks">${c.batches.map((b) => `<label><input type="checkbox" name="batchIds" value="${b._id}" ${old?.batchIds.includes(b._id) ? 'checked' : ''}> Class ${esc(b.batchClass)} · ${esc(b.name)}</label>`).join('') || 'No assigned batches. Ask the administrator for access.'}</div>
 <div class="paper-ticks"><label><input type="checkbox" name="fullscreen" ${old?.fullscreen === false ? '' : 'checked'}> Require fullscreen</label>
 <label><input type="checkbox" name="shuffle" ${old?.shuffle ? 'checked' : ''}> Shuffle questions within sections</label></div>
 ${presets(c, control)}
 <div class="exam-row"><h3>Sections</h3><span data-preset-actions>${control('fill', 'Fill preset gaps')} ${control('custom', 'Convert to custom')}</span>${control('section', '+ Add section')}</div>
 <p data-message role="status"></p><div data-sections></div>
 <div class="exam-card"><div class="exam-row"><h3>Approved questions</h3><b data-active></b></div>
 <p>Choose a section above, then add questions. Multiple batches require shared questions.</p>
 <div class="exam-grid">${input('keyword', 'Search', '', 'maxlength="100"')}
 ${select('subjectId', 'Subject', subjects(c), '', 'All subjects')}
 <div data-chapter>${select('chapterId', 'Chapter', chapters(c), '', 'All chapters')}</div>
 ${select('type', 'Type', c.settings.types, '', 'All types')}
 ${select('difficulty', 'Difficulty', c.settings.difficulties, '', 'All levels')}</div>
 ${control('search', 'Search bank')}
 <details><summary>Random selection</summary><p>Uses subject, chapter, type and difficulty. Search text is ignored.</p>
 ${input('amount', 'Questions to add', 5, 'type="number" min="1" max="200"')}${control('sample', 'Add random questions')}<p data-sample-report role="status"></p></details><div data-results></div></div>
 <div class="exam-row paper-save"><b data-total></b><button type="submit" class="button primary">Save draft</button></div>
 </form>`;
  const form = root.querySelector('form'),
    field = (name) => form.elements.namedItem(name),
    part = (k) => form.querySelector('[data-' + k + ']');
  function totals() {
    part('preset-actions').hidden = !sections.some((s) => s.target);
    const selected = sections[active];
    field('type').disabled = !!selected.target;
    if (selected.target) field('type').value = selected.questionType;
    part('total').textContent =
      sections.reduce((n, s) => n + s.items.length, 0) +
      ' questions · ' +
      sections.reduce((n, s) => n + s.items.length * s.marks, 0) +
      ' marks';
    part('active').textContent = 'Adding to ' + sections[active].name;
    form.querySelectorAll('[data-build=add]').forEach((b) => {
      const added = sections.some((s) => s.items.some((i) => i.id === rows[b.dataset.index]._id));
      b.disabled =
        added ||
        !!(
          selected.target &&
          (selected.items.length >= selected.target ||
            !selected.subjectIds.includes(rows[b.dataset.index].subjectId) ||
            selected.questionType !== rows[b.dataset.index].type)
        );
      b.textContent = added ? 'Added' : '+ Add';
    });
  }
  function draw() {
    part('sections').innerHTML = sections
      .map(
        (s, i) => `<div class="paper-section ${active === i ? 'selected' : ''}" data-section="${i}">
   <div class="exam-row">${control('active', active === i ? 'Selected' : 'Select section', i, active === i ? 'primary' : '')}<span>${s.items.length}${s.target ? ' / ' + s.target : ''} questions</span>
   <div class="actions">${i ? control('up', 'Move up', i) : ''}${sections.length > 1 ? control('delete', 'Remove section', i) : ''}</div></div>
   <div class="exam-grid">${input('name', 'Section name', s.name, 'required maxlength="70"')}${input('marks', 'Correct marks', s.marks, 'required type="number" min="1" max="100"')}${input('penalty', 'Wrong answer penalty', s.penalty, 'required type="number" min="0" max="100"')}</div>
   ${s.items.map((q, j) => `<div class="exam-row"><span>${j + 1}. ${esc(q.code)} · v${q.version} · ${q.type}</span><div class="actions">${j ? control('move', '↑', j) : ''}${control('remove', 'Remove', j)}</div></div>`).join('')}</div>`,
      )
      .join('');
    totals();
  }
  async function search() {
    const token = ++request;
    const forBatches = new FormData(form).getAll('batchIds').join(',');
    const s = sections[active];
    const filters = { ...query, builder: '1' };
    if (s.target) {
      filters.type = s.questionType;
      if (!s.subjectIds.includes(filters.subjectId)) {
        delete filters.subjectId;
        delete filters.chapterId;
        filters.subjectIds = s.subjectIds.join(',');
      }
    }
    const data = await api(
      '/exams/questions?' + new URLSearchParams({ ...filters, status: 'Approved', forBatches, page }),
    );
    if (token !== request || !form.isConnected) return;
    rows = data.rows;
    page = data.page;
    part('results').innerHTML =
      rows
        .map(
          (q, i) => `<article class="exam-card">
   <div class="exam-row"><b>${q.code} · v${q.version}</b><button class="button small" type="button" data-paper="preview" data-id="${q._id}?version=${q.version}">Preview</button>${control('add', '+ Add', i)}</div><div></div>
   <div class="exam-text">${math(q.prompt)}</div><small>${metadata(c, q)}</small></article>`,
        )
        .join('') +
      `<div class="exam-row">${page > 1 ? control('prev', 'Previous') : ''}<p>${data.total} matches · Page ${page} of ${data.pages}</p>${page < data.pages ? control('next', 'Next') : ''}</div>`;
    totals();
  }
  form.oninput = (e) => {
    const group = e.target.closest('[data-section]');
    if (!group) return;
    const { name, value } = e.target;
    sections[group.dataset.section][name] = name === 'name' ? value : Number(value);
    totals();
  };
  form.onchange = (e) => {
    if (e.target.name === 'batchIds') {
      page = 1;
      search().catch((err) => (part('results').textContent = err.message));
    }
    if (e.target.name === 'subjectId')
      part('chapter').innerHTML = select(
        'chapterId',
        'Chapter',
        chapters(c, e.target.value),
        '',
        'All chapters',
      );
  };
  function filter() {
    query = { search: field('keyword').value.trim() };
    for (const key of ['subjectId', 'chapterId', 'type', 'difficulty']) query[key] = field(key).value;
    page = 1;
    return search();
  }
  form.onkeydown = (e) => {
    if (e.target.name === 'keyword' && e.key === 'Enter') {
      e.preventDefault();
      run(filter);
    }
  };
  form.onclick = (e) => {
    const el = e.target.closest('[data-build]');
    if (!el) return;
    const action = el.dataset.build,
      j = Number(el.dataset.index),
      i = Number(el.closest('[data-section]')?.dataset.section);
    if (action === 'sample' || action === 'fill')
      return run(async () => {
        const pending = fillSections(form, sections, active, action === 'fill');
        form.inert = true;
        let msg;
        try {
          msg = await pending;
        } finally {
          form.inert = false;
        }
        part(action === 'sample' ? 'sample-report' : 'message').textContent = msg;
        draw();
      });
    if (action === 'custom') {
      for (const s of sections) {
        delete s.target;
        delete s.questionType;
        delete s.subjectIds;
      }
      part('message').textContent = 'Custom sections selected. Counts and types are unrestricted.';
    }
    if (action === 'search') return run(filter);
    if (action === 'next' || action === 'prev') {
      page += action === 'next' ? 1 : -1;
      return run(search);
    }
    if (action === 'preset' || action === 'short') {
      return run(async () => {
        if (!applyPreset(form, sections, action === 'preset')) return;
        active = 0;
        page = 1;
        query = {};
        part('message').textContent =
          'Select Fill preset gaps to randomly fill all sections from approved questions.';
        draw();
        search().catch((err) => (part('results').textContent = err.message));
      });
    }
    if (action === 'section') {
      sections.push(section(sections.length + 1));
      active = sections.length - 1;
    }
    if (action === 'active') active = i;
    if (action === 'delete') {
      if (!confirm('Remove this section?')) return;
      sections.splice(i, 1);
      active = 0;
    }
    if (action === 'up') {
      [sections[i - 1], sections[i]] = [sections[i], sections[i - 1]];
      active = i - 1;
    }
    if (action === 'add') {
      const { _id, code, version, type } = rows[j];
      sections[active].items.push({ id: _id, code, version, type });
    }
    if (action === 'remove') sections[i].items.splice(j, 1);
    if (action === 'move') {
      const a = sections[i].items;
      [a[j - 1], a[j]] = [a[j], a[j - 1]];
    }
    draw();
    if (['active', 'up', 'delete', 'section', 'custom'].includes(action)) {
      page = 1;
      search().catch((err) => (part('results').textContent = err.message));
    }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      const data = new FormData(form);
      const body = {
        rev: old?.rev,
        title: data.get('title'),
        instructions: data.get('instructions'),
        duration: Number(data.get('duration')),
        batchIds: data.getAll('batchIds'),
        fullscreen: data.has('fullscreen'),
        shuffle: data.has('shuffle'),
        sections,
      };
      const saved = await api('/exams/papers' + (old ? '/' + old._id : ''), old ? 'PUT' : 'POST', body);
      await open(saved.id);
      root.scrollIntoView({ block: 'start' });
    });
  };
  draw();
  search().catch((e) => (part('results').textContent = e.message));
}
