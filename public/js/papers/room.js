import { math } from '../question-bank/preview.js';
import { esc } from '../core/format.js';
import { sync } from './sync.js';

const labels = {
  fresh: 'Not visited',
  blank: 'Not answered',
  done: 'Answered',
  flag: 'Marked for review',
  both: 'Answered & marked',
};
const color = (r) =>
  r.marked ? (r.answer ? 'both' : 'flag') : r.answer ? 'done' : r.visited ? 'blank' : 'fresh';
const button = (key, title, cls = '') =>
  `<button type="button" class="${cls}" data-cbt="${key}">${title}</button>`;
function counts(responses) {
  const totals = {};
  for (const r of responses) totals[color(r)] = (totals[color(r)] || 0) + 1;
  return Object.entries(labels)
    .map(([k, v]) => `<span><b class="tile ${k}">${totals[k] || 0}</b> ${v}</span>`)
    .join('');
}
export function room(root, data, user) {
  const { paper, responses, sections, order } = data;
  const questions = sections.flatMap((s, i) => s.items.map((q) => ({ ...q, section: i })));
  let pos =
      data.position ??
      Math.max(
        0,
        order.findIndex((i) => !responses[i].visited),
      ),
    warnings = data.warnings;
  let stopped = false,
    submitting = false,
    timer;
  const controller = new AbortController(),
    opts = { signal: controller.signal };
  const el = (k) => root.querySelector('[data-' + k + ']');
  root.innerHTML = `<header><div><strong>${esc(paper.title)}</strong><small>${esc(user.name)} · ${esc(user.username)}</small></div>
 <div><span data-sync role="status">Connected</span><b data-clock></b><span class="time-warning" role="alert" data-notice></span></div></header>
 <div class="cbt-tabs">${sections.map((s, i) => button('section' + i, esc(s.name))).join('')}</div>
 <div class="cbt-body">
 <div class="cbt-main"><div class="cbt-info"><b data-number></b><span data-spent></span><span data-marks></span>${button('palette', 'Questions', 'mobile-palette')}</div>
 <div class="cbt-task" data-task></div>
 <div class="cbt-actions">${button('prev', 'Previous')}${button('review', 'Mark for Review & Next')}${button('clear', 'Clear Response')}${button('next', 'Save & Next', 'blue')}</div></div>
 <aside data-side><div class="cbt-info"><strong>Question palette</strong>${button('palette', 'Close', 'mobile-palette')}</div>
 <label class="cbt-filter">Show <select data-filter><option value="">All questions</option><option value="todo">Unanswered</option><option value="fresh">Not visited</option><option value="review">Marked for review</option><option value="done">Answered</option></select></label>
 <div class="cbt-legend" data-legend></div><div data-grid></div></aside></div>
 <footer><span data-warnings></span>${button('instructions', 'Instructions')}${button('submit', 'Submit', 'blue')}</footer>
 <div class="cbt-cover" data-dialog hidden></div><div class="cbt-cover" data-lock hidden></div>
 <div class="cbt-cover" data-network hidden><section role="alert"><h2>Connection interrupted</h2><p data-reconnect></p><strong data-network-clock></strong><p>Keep this tab open. The test will resume automatically after the server checks your connection.</p></section></div>`;
  const task = el('task'),
    popup = el('dialog'),
    network = el('network'),
    lock = el('lock'),
    status = el('sync');
  const spent = order.map((_, i) => (data.timeSpent?.[i] || 0) * 1000);
  let last = performance.now(),
    visible = true,
    lastWarning = Infinity;
  function track() {
    const now = performance.now();
    if (visible) spent[order[pos]] += Math.min(2000, now - last);
    last = now;
    visible = !document.hidden && popup.hidden && lock.hidden && network.hidden;
  }
  function progress() {
    track();
    let remaining = paper.duration * 60;
    return {
      position: pos,
      timeSpent: spent.map((ms) => {
        const n = Math.min(remaining, Math.floor(ms / 1000));
        remaining -= n;
        return n;
      }),
    };
  }
  function showNetwork(blocked, message) {
    if (message) el('reconnect').textContent = message;
    if (network.hidden !== blocked) return;
    network.hidden = !blocked;
    guard();
    track();
    if (!blocked)
      for (const image of task.querySelectorAll('img'))
        if (image.complete && !image.naturalWidth) image.src = image.src;
  }
  const save = sync(data, status, finish, progress, showNetwork);
  window.addEventListener('offline', save.offline, opts);
  window.addEventListener('online', save.reconnect, opts);
  el('filter').onchange = palette;
  function finish(message) {
    if (stopped) return;
    stopped = true;
    save.stop();
    clearInterval(timer);
    controller.abort();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (!root.isConnected) return;
    root.className = 'loading-screen';
    root.innerHTML = `<h2>${esc(message)}</h2>${button('home', 'Return to My tests', 'button primary')}`;
    root.querySelector('button').onclick = () => location.reload();
  }
  const current = () => responses[order[pos]];
  function palette() {
    el('legend').innerHTML = counts(responses);
    const filter = el('filter').value;
    let start = 0;
    el('grid').innerHTML = sections
      .map(
        (s) =>
          `<h3>${esc(s.name)}</h3><div class="cbt-grid">${s.items
            .map(() => {
              const i = start++,
                k = color(responses[order[i]]);
              const r = responses[order[i]];
              if (
                filter &&
                !(filter === 'review'
                  ? r.marked
                  : filter === 'todo'
                    ? !r.answer
                    : filter === 'done'
                      ? r.answer
                      : k === filter)
              )
                return '';
              return `<button class="tile ${k}" aria-label="Question ${i + 1}, ${labels[k]}" aria-current="${i === pos}" data-cbt="jump${i}">${i + 1}</button>`;
            })
            .join('')}</div>`,
      )
      .join('');
    for (const grid of el('grid').querySelectorAll('.cbt-grid')) {
      if (!grid.children.length) {
        grid.previousElementSibling.hidden = true;
        grid.hidden = true;
      }
    }
    if (!el('grid').querySelector('button')) el('grid').textContent = 'No matching questions.';
    root.querySelector('[data-cbt=review]').textContent = current().marked
      ? 'Unmark & Next'
      : 'Mark for Review & Next';
  }
  function show(index) {
    track();
    const oldPos = pos;
    pos = Math.min(order.length - 1, Math.max(0, index));
    const id = order[pos],
      q = questions[id],
      s = sections[q.section],
      r = current();
    if (!r.visited || oldPos !== pos) {
      r.visited = true;
      save.changed();
    }
    el('side').classList.remove('open');
    root.querySelectorAll('.cbt-tabs button').forEach((b, i) => {
      b.classList.toggle('selected', i === q.section);
      if (i === q.section) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    root.querySelector('[data-cbt=prev]').disabled = pos === 0;
    el('number').textContent = 'Question ' + (pos + 1) + ' / ' + order.length;
    el('marks').textContent = q.type + ' · +' + s.marks + ' / −' + s.penalty;
    const figure = (k) =>
      q.slots.includes(k)
        ? `<img src="/api/exams/mine/${paper._id}/image/${id}/${k}" alt="Question diagram">`
        : '';
    task.innerHTML =
      `<div class="exam-text">${math(q.prompt)}${figure('prompt')}</div>` +
      (q.type === 'MCQ'
        ? q.options
            .map(
              (v, i) =>
                `<label class="cbt-option"><input type="radio" name="answer" value="${i}" ${r.answer === String(i) ? 'checked' : ''}><b>${'ABCD'[i]}.</b><span class="exam-text">${math(v)}${figure(String(i))}</span></label>`,
            )
            .join('')
        : `<label>Integer answer <input name="number" inputmode="numeric" maxlength="13" value="${esc(r.answer)}"></label>
     <div class="cbt-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '-', 0, '⌫'].map((k) => button('key' + k, k)).join('')}</div>`);
    task.scrollTop = 0;
    updateTime();
    palette();
  }
  function number(field) {
    const value = field.value;
    if (!/^-?[0-9]{0,12}$/.test(value)) {
      field.value = current().answer;
      return;
    }
    current().answer = value === '-' ? '' : value;
    palette();
    save.changed(350);
  }
  task.oninput = (e) => {
    if (e.target.name === 'number') number(e.target);
    if (e.target.name === 'answer') {
      current().answer = e.target.value;
      palette();
      save.changed();
    }
  };
  function dialog(html) {
    popup.hidden = false;
    popup.innerHTML = `<section>${html}</section>`;
    popup.querySelector('button')?.focus();
  }
  function updateTime() {
    const sec = Math.floor(spent[order[pos]] / 1000);
    el('spent').textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + ' here';
  }
  function sectionSummary() {
    let offset = 0;
    return sections
      .map((s) => {
        const group = responses.slice(offset, offset + s.items.length);
        const first = offset;
        offset += group.length;
        return button(
          'return' + first,
          esc(s.name) +
            ' · ' +
            group.filter((r) => r.answer).length +
            '/' +
            group.length +
            ' answered · ' +
            group.filter((r) => r.marked).length +
            ' marked',
          'summary-jump',
        );
      })
      .join('');
  }
  function clock() {
    if (!root.isConnected) return finish('');
    track();
    updateTime();
    const n = save.remain();
    if ((n <= 60 && lastWarning > 60) || (n <= 300 && lastWarning > 300)) {
      lastWarning = n;
      el('notice').textContent = (n <= 60 ? 'One minute' : 'Five minutes') + ' or less remaining';
      el('clock').classList.add('flash');
      setTimeout(() => el('clock')?.classList.remove('flash'), 4000);
    }
    el('clock').textContent = [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':');
    el('clock').classList.toggle('urgent', n <= 300);
    if (!network.hidden) el('network-clock').textContent = el('clock').textContent;
    if (!n) finish('Time is up. Your last saved answers are final.');
  }
  function guard() {
    lock.hidden = !(paper.fullscreen && !document.fullscreenElement);
    if (!lock.hidden) {
      lock.innerHTML = `<section><h2>Return to fullscreen</h2><p>The timer continues running.</p>${button('resume', 'Resume in fullscreen', 'blue')}</section>`;
      lock.querySelector('button').focus();
    }
    for (const node of root.children)
      if (node !== network)
        node.inert =
          !network.hidden || (node !== lock && (!lock.hidden || (node !== popup && !popup.hidden)));
  }
  function flag(kind) {
    if (stopped || submitting) return;
    save.flag(kind);
    warnings++;
    el('warnings').textContent = 'Events logged · ' + warnings;
  }
  root.addEventListener(
    'click',
    async (e) => {
      const key = e.target.closest('[data-cbt]')?.dataset.cbt;
      if (!key || stopped || !network.hidden) return;
      if (key === 'resume') {
        try {
          await document.documentElement.requestFullscreen();
        } catch {
          lock.querySelector('p').textContent = 'Fullscreen unavailable. Check browser permissions.';
        }
        return;
      }
      if (submitting) return;
      if (key.startsWith('return')) {
        popup.hidden = true;
        show(Number(key.slice(6)));
      }
      if (key === 'palette') el('side').classList.toggle('open');
      if (key.startsWith('section'))
        show(order.findIndex((i) => questions[i].section === Number(key.slice(7))));
      if (key.startsWith('jump')) show(Number(key.slice(4)));
      if (key.startsWith('key')) {
        const k = key.slice(3),
          field = task.querySelector('[name=number]');
        field.value =
          k === '⌫'
            ? field.value.slice(0, -1)
            : k === '-'
              ? field.value.startsWith('-')
                ? field.value.slice(1)
                : '-' + field.value
              : field.value + k;
        number(field);
      }
      if (key === 'prev') show(pos - 1);
      if (key === 'clear') {
        current().answer = '';
        save.changed(0);
        show(pos);
      }
      if (key === 'next' || key === 'review') {
        current().marked = key === 'review' && !current().marked;
        save.changed(0);
        show(pos + 1);
      }
      if (key === 'instructions')
        dialog(
          `<h2>Instructions</h2><p class="exam-text">${esc(paper.instructions)}</p><p>All selected answers are saved automatically. Marked answers still count. Blank questions earn zero. The clock continues if you leave the page.</p>${button('back', 'Back to test')}`,
        );
      if (key === 'submit')
        dialog(
          `<h2>Submit your test?</h2><div class="cbt-legend">${counts(responses)}</div>${sectionSummary()}<p>You cannot change answers after submission.</p>${button('back', 'Keep working')} ${button('confirm', 'Submit test', 'blue')}`,
        );
      if (key === 'back') popup.hidden = true;
      if (key === 'confirm') {
        submitting = true;
        dialog(
          '<h2>Submitting…</h2><p>Keep this tab open. If disconnected, answers will retry until time runs out.</p>',
        );
        save.submit();
      }
      guard();
    },
    opts,
  );
  document.addEventListener(
    'fullscreenchange',
    () => {
      if (!document.fullscreenElement) flag('Fullscreen exited');
      guard();
    },
    opts,
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      track();
      if (document.hidden) flag('Tab hidden');
      else clock();
    },
    opts,
  );
  window.addEventListener('blur', () => flag('Focus lost'), opts);
  window.addEventListener(
    'beforeunload',
    (e) => {
      e.preventDefault();
      e.returnValue = true;
    },
    opts,
  );
  for (const type of ['copy', 'cut', 'paste', 'contextmenu', 'dragstart'])
    root.addEventListener(type, (e) => e.preventDefault(), opts);
  el('warnings').textContent = 'Events logged · ' + warnings;
  show(pos);
  guard();
  timer = setInterval(clock, 500);
  clock();
}
