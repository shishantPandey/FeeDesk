import { esc } from '../core/format.js';
import { api } from '../core/api.js';

const names = ['Mathematics', 'Physics', 'Chemistry'];
export function presets(c, control) {
  return `<details class="exam-card"><summary>JEE Main practice presets</summary>
 <p>Select one or more class subjects for each group. The full preset has 20 MCQs and 5 integers per subject. Short practice has 4 MCQs and 1 integer per subject.</p>
 ${names
   .map(
     (name, i) => `<fieldset><legend>${name}</legend><div class="paper-ticks">
 ${c.subjects.map((s) => `<label><input type="checkbox" name="preset${i}" value="${s._id}" ${(i === 0 ? /^math(s|ematics)?$/i.test(s.name) : name.toLowerCase() === s.name.toLowerCase()) ? 'checked' : ''}>Class ${s.classNo} · ${esc(s.name)}</label>`).join('')}</div></fieldset>`,
   )
   .join('')}
 <div class="actions">${control('preset', 'Full · 75 questions · 180 min')}${control('short', 'Short · 15 questions · 36 min')}</div></details>`;
}
export function applyPreset(form, sections, full) {
  const data = new FormData(form),
    used = new Set();
  const next = names.flatMap((name, i) => {
    const subjectIds = data.getAll('preset' + i);
    if (!subjectIds.length) throw Error('Choose subjects for ' + name + '.');
    for (const id of subjectIds) {
      if (used.has(id)) throw Error('Assign each subject to just one group.');
      used.add(id);
    }
    return ['MCQ', 'Integer'].map((questionType, j) => ({
      name: name + ' · ' + questionType,
      questionType,
      subjectIds,
      target: (full ? 5 : 1) * (j ? 1 : 4),
      marks: 4,
      penalty: 1,
      items: [],
    }));
  });
  if (!confirm('Replace the current sections and duration with this practice preset?')) return false;
  sections.splice(0, sections.length, ...next);
  form.elements.namedItem('duration').value = full ? 180 : 36;
  return true;
}
export async function fillSections(form, sections, active, all) {
  const data = new FormData(form);
  const targets = all ? sections.filter((s) => s.target > s.items.length) : [sections[active]];
  const groups = targets.map((s) => {
    const subject = data.get('subjectId');
    const available = s.target ? s.target - s.items.length : 200;
    const count = all ? available : Math.min(available, Number(data.get('amount')));
    if (!all && ((!subject && !s.target) || (!data.get('type') && !s.target)))
      throw Error('Select a subject and type for random selection.');
    if (!all && s.target && subject && !s.subjectIds.includes(subject))
      throw Error('Select a subject from the active preset group.');
    return {
      subjectIds: !all && subject ? [subject] : s.subjectIds,
      type: s.questionType || data.get('type'),
      count,
      chapterId: all ? '' : data.get('chapterId'),
      difficulty: all ? '' : data.get('difficulty'),
    };
  });
  if (!groups.length || groups.some((g) => g.count <= 0))
    throw Error('No unfilled places. Check the requested count.');
  const exclude = sections.flatMap((s) => s.items.map((i) => i.id));
  const { selections } = await api('/exams/selection', 'POST', {
    groups,
    exclude,
    batchIds: data.getAll('batchIds'),
  });
  const shortages = [];
  selections.forEach((rows, i) => {
    targets[i].items.push(...rows);
    const missing = groups[i].count - rows.length;
    if (missing) shortages.push(targets[i].name + ' needs ' + missing + ' more');
  });
  return (
    selections.flat().length +
    ' added. ' +
    (shortages.length ? 'Insufficient approved questions. ' + shortages.join(', ') : '')
  );
}
