import { esc } from '../core/format.js';
export const btn = (title, action, id = '', extra = '') =>
  `<button type="button" class="button ${extra}" data-q="${action}" data-id="${esc(id)}">${esc(title)}</button>`;
export function select(name, title, items, value = '', placeholder = '', attrs = '') {
  const rows = items.map((item) => (typeof item === 'string' ? [item, item] : item));
  if (placeholder) rows.unshift(['', placeholder]);
  return `<label class="field"><span>${esc(title)}</span><select name="${name}" ${attrs}>${rows.map(([id, label]) => `<option value="${esc(id)}" ${String(id) === String(value) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
}
export const input = (name, label, value = '', attrs = '') =>
  `<label class="field"><span>${esc(label)}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
export const subjects = (c) => c.subjects.map((s) => [s._id, 'Class ' + s.classNo + ' · ' + s.name]);
export const chapters = (c, id) =>
  c.chapters.filter((x) => !id || x.subjectId === id).map((x) => [x._id, x.name]);
export const batches = (c, id) =>
  c.batches
    .filter((b) => !id || Number(b.batchClass) === c.subjects.find((s) => s._id === id)?.classNo)
    .map((b) => [b._id, b.name]);
export const label = (list, id) => list.find((x) => x._id === id)?.name || '—';
export const imageUrl = (q, slot) =>
  '/api/exams/questions/' + q._id + '/images/' + slot + '?version=' + q.selected;
export function metadata(c, q) {
  return esc(
    [
      label(c.subjects, q.subjectId),
      label(c.chapters, q.chapterId),
      q.topic,
      q.batchId ? label(c.batches, q.batchId) : 'Shared',
      q.type,
      q.difficulty,
    ]
      .filter(Boolean)
      .join(' · '),
  );
}
