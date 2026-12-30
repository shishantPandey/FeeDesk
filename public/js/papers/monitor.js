import { api } from '../core/api.js';
import { esc } from '../core/format.js';
import { can } from '../core/permissions.js';
import { label } from '../question-bank/ui.js';

export async function monitor(host, p, c, when, run) {
  const path = '/exams/papers/' + p._id;
  const batch = (id) => esc(label(c.batches, id));
  host.innerHTML = `<section class="exam-card"><div class="exam-row"><h3>Attendance</h3><button type="button" class="button" data-poll>Refresh now</button></div>
 <p data-updated role="status"></p>
 <div class="exam-grid"><label class="field">Find student<input type="search" data-find placeholder="Name, ID or roll"></label>
 <label class="field">Batch<select data-group><option value="">All batches</option>${p.batchIds.map((id) => `<option value="${id}">${batch(id)}</option>`).join('')}</select></label>
 <label class="field">Show<select data-mode><option value="">All attempts</option><option>Connected</option><option>Disconnected</option><option>Paused</option><option>Flagged</option><option>Submitted</option></select></label></div>
 <div data-attendance></div></section>`;
  const field = (k) => host.querySelector('[data-' + k + ']'),
    list = field('attendance');
  let data,
    timer,
    pending = false,
    revoked = false;
  function paint() {
    if (!data) return;
    const open = new Set([...list.querySelectorAll('[open]')].map((el) => el.dataset.member));
    const { now, rows, waiting } = data;
    const mode = field('mode').value,
      query = field('find').value.trim().toLowerCase(),
      group = field('group').value;
    const matches = (r) =>
      (!group || r.batchId === group) &&
      (!query ||
        String(r.roll) === query ||
        r.name.toLowerCase().includes(query) ||
        r.code.toLowerCase().includes(query));
    const status = (r) =>
      r.status === 'In progress'
        ? r.released || now - Date.parse(r.lastSeen) > 45000
          ? 'Disconnected'
          : 'Connected'
        : r.status;
    const all = rows.filter(matches),
      absent = waiting.filter(matches);
    const selected = all.filter(
      (r) =>
        !mode ||
        (mode === 'Flagged'
          ? r.warnings
          : mode === 'Submitted'
            ? /submitted/i.test(r.status)
            : mode === status(r)),
    );
    const who = (r) => `${esc(r.name)} · ${batch(r.batchId)} #${esc(r.roll)}`;
    list.innerHTML = `<p>${all.length} started · ${all.filter((r) => status(r) === 'Connected').length} connected · ${all.filter((r) => status(r) === 'Disconnected').length} disconnected · ${all.filter((r) => r.status === 'Paused').length} paused · ${all.filter((r) => r.warnings).length} flagged · ${all.filter((r) => /submitted/i.test(r.status)).length} submitted</p>
   <details data-member="waiting" ${open.has('waiting') ? 'open' : ''}><summary>${absent.length} enrolled students without attempts</summary>${absent.map((r) => `<p>${who(r)} · ${esc(r.code)}</p>`).join('')}</details>
   ${
     selected
       .map(
         (
           r,
         ) => `<details class="exam-card" data-member="${r._id}" ${open.has(r._id) ? 'open' : ''}><summary>${who(r)} · ${status(r)} · ${r.answered}/${p.count} answered · ${r.warnings} alerts</summary>
   <p>Deadline · ${when(r.deadline)} · Pause time ${Math.round(r.pauseMs / 1000)}s · ${r.pauseCount || 0} pauses recorded</p>
   <progress max="${p.count}" value="${r.answered}"></progress>
   <p>${esc(r.code)} · Started ${when(r.startedAt)} · Last sync ${when(r.lastSeen)} ${r.position !== undefined ? '· Question ' + (r.position + 1) : ''}</p>
   ${r.events.map((e) => `<p>${when(e.at)} · ${esc(e.kind)}</p>`).join('')}
   ${['In progress', 'Paused'].includes(r.status) && !r.released && can('recoverAttempt') ? `<button type="button" class="button" data-recover="${r._id}">Release connection</button>` : ''}</details>`,
       )
       .join('') || '<p>No matching attempts.</p>'
   }`;
  }
  async function poll() {
    if (pending || !host.isConnected) return;
    clearTimeout(timer);
    pending = true;
    try {
      if (document.hidden) return;
      data = await api(path + '/monitor');
      if (!host.isConnected) return;
      field('updated').textContent =
        data.phase +
        ' · Updated ' +
        new Date(data.now).toLocaleTimeString() +
        (['Live', 'Scheduled'].includes(data.phase)
          ? ' · Checks every 15 seconds. Pauses are estimates until reconnection. A missed sync for 45 seconds counts as disconnected.'
          : '');
      paint();
    } catch (err) {
      field('updated').textContent = err.message;
      if (err.status === 403 || err.status === 404) {
        revoked = true;
        list.replaceChildren();
        data = null;
        return;
      }
    } finally {
      pending = false;
      if (host.isConnected && !revoked && (!data || ['Live', 'Scheduled'].includes(data.phase)))
        timer = setTimeout(poll, 15000);
    }
  }
  field('poll').onclick = poll;
  for (const key of ['find', 'group', 'mode']) field(key).oninput = paint;
  list.onclick = (e) => {
    const attemptId = e.target.dataset.recover;
    if (!attemptId) return;
    const row = data.rows.find((r) => r._id === attemptId);
    if (
      !confirm(
        'Disconnect ' +
          row.name +
          ' so they can resume immediately? Their last saved answers and deadline will be preserved. Unsaved edits may be lost.',
      )
    )
      return;
    run(async () => {
      await api(path + '/recover', 'POST', { attemptId, lastSeen: row.lastSeen });
      await poll();
    });
  };
  await poll();
}
