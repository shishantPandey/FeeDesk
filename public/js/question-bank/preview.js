import katex from '/vendor/katex.mjs';
import { esc } from '../core/format.js';
import { select, imageUrl, btn } from './ui.js';

export function math(src) {
  return src
    .split('$')
    .map((part, i) => {
      if (!(i % 2)) return esc(part);
      try {
        return katex.renderToString(part, {
          output: 'mathml',
          trust: false,
          maxExpand: 200,
          maxSize: 10,
        });
      } catch {
        return '<strong class="balance">Check formula</strong>';
      }
    })
    .join('');
}
export function preview(c, urls) {
  const figure = (key) =>
    urls[key] ? `<img src="${esc(urls[key])}" alt="Diagram for ${esc(key)}">` : '';
  return `<section class="exam-preview">
 <div class="exam-row"><b>${esc(c.type)}</b><span>+${esc(c.marks)} / −${esc(c.penalty)} · ${esc(c.seconds)} sec</span></div>
 <div class="exam-text">${math(c.prompt)}${figure('prompt')}</div>
 ${c.options.map((v, i) => `<div class="exam-choice"><b>${'ABCD'[i]}</b><div class="exam-text">${math(v)}${figure(i)}</div></div>`).join('')}
 ${
   c.answer !== undefined
     ? `<div class="exam-key"><strong>Answer · ${esc(c.type === 'MCQ' ? 'ABCD'[c.answer] || 'Choose an option' : c.answer)}</strong>
 <div class="exam-text">${math(c.solution)}${figure('solution')}</div></div>`
     : ''
 }
 </section>`;
}
export function detail(q) {
  const v = q.content,
    a = q.access,
    id = q._id;
  const current = q.selected === q.version;
  return `<section class="panel exam-box"><div class="exam-row">${btn('← Question bank', 'bank')}
 ${select(
   'version',
   'Version',
   Array.from({ length: q.version }, (_, i) => [q.version - i, 'Version ' + (q.version - i)]),
   q.selected,
 )}</div>
 <h2>${esc(q.code)} · ${current ? q.status : 'Previous version'}</h2>
 <p>Class ${v.classNo} · ${esc([v.subject, v.chapter, v.topic, v.difficulty, v.tags, v.source].filter(Boolean).join(' · '))}</p>
 ${preview(v, Object.fromEntries(Object.keys(v.images).map((k) => [k, imageUrl(q, k)])))}
 <div class="actions">
 ${current && a.edit ? btn('Edit', 'edit', id) : ''}
 ${a.duplicate ? btn('Duplicate', 'duplicate', id) : ''}
 ${current && a.submit ? btn('Submit for review', 'submit', id, 'primary') : ''}
 ${current && a.review ? btn('Approve', 'approve', id, 'primary') + btn('Request changes', 'return', id) : ''}
 ${current && a.archive ? (q.status === 'Archived' ? btn('Restore draft', 'restore', id) : btn('Archive', 'archive', id, 'danger')) : ''}
 </div>
 <h3>Version history</h3>
 ${q.log
   .slice()
   .reverse()
   .map(
     (e) =>
       `<div class="exam-event"><b>v${e.number} · ${esc(e.action)}</b> · ${esc(e.by)} · ${new Date(e.at).toLocaleString('en-IN')}${e.note ? '<p>' + esc(e.note) + '</p>' : ''}</div>`,
   )
   .join('')}</section>`;
}
