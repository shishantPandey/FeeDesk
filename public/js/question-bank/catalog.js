import { esc } from '../core/format.js';
import { can } from '../core/permissions.js';
import { btn, input, select, subjects } from './ui.js';

export function syllabus(c) {
  const edit = can('manageSubjects');
  return `<section class="panel exam-box"><div class="exam-row"><h2>Syllabus</h2><div class="actions">
 ${edit && c.allSubjects ? btn('Add subject', 'subject', '', 'primary') : ''}
 ${edit && c.subjects.length ? btn('Add chapter', 'chapter') : ''}</div></div>
 ${
   c.subjects
     .map(
       (
         s,
       ) => `<section class="exam-subject"><div class="exam-row"><h3>Class ${s.classNo} · ${esc(s.name)}</h3>
 ${edit ? btn('Rename', 'subject', s._id, 'small') : ''}</div>
 ${
   c.chapters
     .filter((ch) => ch.subjectId === s._id)
     .map(
       (ch) =>
         `<div class="exam-row exam-chapter"><div><strong>${esc(ch.name)}</strong><p>${esc(ch.topics.join(' · '))}</p></div>${edit ? btn('Edit chapter', 'chapter', ch._id, 'small') : ''}</div>`,
     )
     .join('') || '<p>No chapters yet.</p>'
 }</section>`,
     )
     .join('') || '<p>Start by adding a subject or ask your administrator for subject access.</p>'
 }
 </section>`;
}
export function catalogForm(c, kind, id) {
  const subject = kind === 'subject';
  const current = (subject ? c.subjects : c.chapters).find((s) => s._id === id) || {};
  return `<form class="panel exam-box" data-catalog="${kind}" data-id="${esc(id)}">
 <h2>${id ? 'Edit' : 'Add'} ${kind}</h2>
 ${subject ? input('classNo', 'Class', current.classNo, 'required type="number" min="1" max="12" ' + (id ? 'readonly' : '')) : select('subjectId', 'Subject', subjects(c), current.subjectId, 'Select subject', 'required ' + (id ? 'disabled' : ''))}
 ${input('name', 'Name', current.name, 'required maxlength="80"')}
 ${subject ? '' : input('topics', 'Topics separated by commas', current.topics?.join(', '), 'maxlength="2000"')}
 <div class="actions"><button class="button primary">Save ${kind}</button>${btn('Cancel', 'syllabus')}</div>
 </form>`;
}
