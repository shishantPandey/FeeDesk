import { esc } from '../core/format.js';
import { btn, select, input, subjects, chapters, batches, imageUrl } from './ui.js';
import { preview } from './preview.js';

function part(slot, title, value, src) {
  const long = slot === 'prompt' || slot === 'solution';
  return `<div class="exam-part">
 <label class="field">${title}<textarea data-math name="${slot}" rows="${long ? 4 : 2}" maxlength="${long ? (slot === 'prompt' ? 6000 : 8000) : 1500}" ${slot === 'prompt' ? 'required' : ''}>${esc(value)}</textarea></label>
 <div class="exam-row"><label class="exam-upload">Attach diagram<input type="file" data-file="${slot}" accept="image/png,image/webp,image/jpeg"></label>
 <button class="button small" type="button" data-remove="${slot}" ${src ? '' : 'hidden'}>Remove diagram</button></div>
 </div>`;
}
const samples = [
  ['Fraction', '\\frac{a}{b}'],
  ['Power', 'x^{2}'],
  ['Root', '\\sqrt{x}'],
  ['Integral', '\\int_{0}^{1} x\\,dx'],
  ['Sum', '\\sum_{i=1}^{n}i'],
  ['Subscript', 'x_{1}'],
  ['Greek', '\\alpha'],
];
export function editor(host, c, q, duplicate) {
  const v = q?.content || {},
    editing = q && !duplicate;
  const sid = v.subjectId || c.subjects[0]?._id;
  const urls = Object.fromEntries(Object.keys(v.images || {}).map((key) => [key, imageUrl(q, key)]));
  const pending = new Map();
  host.innerHTML = `<form class="exam-compose">
 <section class="panel exam-box">
 <div class="exam-row"><h2>${editing ? 'New revision' : duplicate ? 'Duplicate question' : 'New question'}</h2>${btn('Cancel', 'bank')}</div>
 <p>Use $ signs for LaTeX. Attach JPG, PNG or WebP diagrams up to 500 KB each (2 MB total).</p>
 <div class="exam-grid">
 ${select('subjectId', 'Subject', subjects(c), sid, '', 'required ' + (editing ? 'disabled' : ''))}
 <div id="chapter-choice"></div><div id="batch-choice"></div>
 <label class="field">Topic<input name="topic" list="topic-list" maxlength="100" value="${esc(v.topic)}"><datalist id="topic-list"></datalist></label>
 ${select('type', 'Type', c.settings.types, v.type)}
 ${select('difficulty', 'Difficulty', c.settings.difficulties, v.difficulty || 'Medium')}
 </div>
 <div class="exam-tools">${samples.map(([label], i) => `<button class="button small" type="button" data-formula="${i}">${label}</button>`).join('')}</div>
 ${part('prompt', 'Question', v.prompt, urls.prompt)}
 <div id="mcq">${Array.from('ABCD', (letter, i) => part(i, 'Option ' + letter, v.options?.[i], urls[i])).join('')}
 ${select(
   'choice',
   'Correct option',
   Array.from('ABCD', (l, i) => [String(i), l]),
   v.type === 'MCQ' ? v.answer : '',
   'Choose answer',
   'required',
 )}</div>
 <div id="integer">${input('integer', 'Correct integer', v.type === 'Integer' ? v.answer : '', 'required pattern="-?[0-9]{1,12}" maxlength="13"')}</div>
 ${part('solution', 'Detailed solution (optional)', v.solution, urls.solution)}
 <div class="exam-grid">
 ${input('marks', 'Correct marks', v.marks ?? 4, 'type="number" min="1" max="100" required')}
 ${input('penalty', 'Penalty for incorrect', v.penalty ?? 1, 'type="number" min="0" max="100" required')}
 ${input('seconds', 'Expected seconds', v.seconds ?? 120, 'type="number" min="1" max="10800" required')}
 ${input('tags', 'Tags', v.tags, 'maxlength="200"')}
 ${input('source', 'Source', v.source, 'maxlength="150"')}
 </div>
 <div class="actions"><button class="button" value="draft">Save draft</button>
 <button class="button primary" value="review">Submit for review</button></div>
 </section>
 <aside class="panel exam-box"><h2>Live preview</h2><div id="question-preview"></div></aside></form>`;

  const form = host.querySelector('form'),
    field = (k) => form.elements.namedItem(k),
    value = (k) => field(k).value;
  function topics() {
    const list = c.chapters.find((x) => x._id === value('chapterId'))?.topics || [];
    form.querySelector('#topic-list').innerHTML = list
      .map((t) => '<option value="' + esc(t) + '"></option>')
      .join('');
  }
  function scope() {
    const id = value('subjectId');
    form.querySelector('#chapter-choice').innerHTML = select(
      'chapterId',
      'Chapter',
      chapters(c, id),
      v.chapterId,
      'Select chapter',
      'required',
    );
    form.querySelector('#batch-choice').innerHTML = select(
      'batchId',
      'Batch access',
      batches(c, id),
      v.batchId,
      c.allBatches ? 'Shared across batches' : 'Select batch',
      (c.allBatches ? '' : 'required ') + (editing ? 'disabled' : ''),
    );
    topics();
  }
  function type() {
    for (const [id, hidden] of [
      ['mcq', value('type') !== 'MCQ'],
      ['integer', value('type') === 'MCQ'],
    ]) {
      const group = form.querySelector('#' + id);
      group.hidden = hidden;
      group.querySelectorAll('input,select,textarea').forEach((el) => (el.disabled = hidden));
    }
  }
  function read() {
    const mcq = value('type') === 'MCQ';
    const data = Object.fromEntries(
      [
        'subjectId',
        'chapterId',
        'batchId',
        'type',
        'difficulty',
        'topic',
        'tags',
        'source',
        'prompt',
        'solution',
      ].map((k) => [k, value(k)]),
    );
    for (const k of ['marks', 'penalty', 'seconds']) data[k] = Number(value(k));
    data.options = mcq ? ['0', '1', '2', '3'].map(value) : [];
    data.answer = value(mcq ? 'choice' : 'integer');
    return data;
  }
  const draw = () => (form.querySelector('#question-preview').innerHTML = preview(read(), urls));
  scope();
  type();
  draw();
  let active = field('prompt'),
    timer;
  form.addEventListener('focusin', (e) => {
    if (e.target.matches('[data-math]')) active = e.target;
  });
  form.addEventListener('click', (e) => {
    const { formula, remove } = e.target.dataset;
    if (formula !== undefined) {
      if (active.disabled) active = field('prompt');
      const snippet = '$' + samples[formula][1] + '$';
      active.setRangeText(snippet, active.selectionStart, active.selectionEnd, 'end');
      active.focus();
      draw();
    }
    if (remove !== undefined) {
      delete urls[remove];
      pending.delete(remove);
      form.querySelector('[data-file="' + remove + '"]').value = '';
      e.target.hidden = true;
      draw();
    }
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'subjectId') scope();
    if (e.target.name === 'chapterId') topics();
    if (e.target.name === 'type') type();
    const slot = e.target.dataset.file,
      file = e.target.files?.[0];
    if (slot !== undefined && file) {
      if (
        file.size > c.settings.maxImageBytes ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      ) {
        e.target.value = '';
        alert('Choose a PNG, JPEG or WebP under 500 KB.');
        return;
      }
      const reader = new FileReader();
      pending.set(
        slot,
        new Promise((resolve) => {
          reader.onloadend = () => {
            resolve(reader.result);
            if (e.target.files[0] !== file) return;
            if (!reader.result) {
              alert('Unable to read the diagram. Choose the file again.');
              return;
            }
            urls[slot] = reader.result;
            form.querySelector('[data-remove="' + slot + '"]').hidden = false;
            draw();
          };
        }),
      );
      reader.readAsDataURL(file);
    }
    draw();
  });
  form.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(draw, 150);
  });
  form.payload = async () => {
    const data = read();
    data.images = {};
    if (duplicate) data.copyFrom = { id: q._id, version: q.selected };
    for (const key of new Set([...Object.keys(urls), ...pending.keys()])) {
      if (data.type === 'Integer' && /^[0-3]$/.test(key)) continue;
      if (!pending.has(key)) data.images[key] = 'keep';
      else {
        const result = await pending.get(key);
        if (!result) throw Error('Choose the diagram file again.');
        data.images[key] = result.split(',')[1];
      }
    }
    if (JSON.stringify(data.images).length > 2800000)
      throw Error('Reduce the combined diagram size to 2 MB.');
    if (editing) data.rev = q.rev;
    return data;
  };
  form.questionId = editing ? q._id : '';
  return form;
}
