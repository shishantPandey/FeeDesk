// Preserve the event as entered. A correction revises accounting totals but
// must not rewrite an earlier operator's actions in the activity list.
export function feeActivity(students, { from, to, staff, kind, page }) {
  const people = new Map(),
    rows = [];
  for (const student of students) {
    function record(action, event, paymentId, amounts = event) {
      if (event.date < from || event.date > to) return;
      const id = event.actor?.id || 'unknown';
      const time = event.at?.getTime?.() || 0;
      if (!people.has(id) || people.get(id).time < time)
        people.set(id, { id, time, actor: event.actor });
      if ((staff && staff !== id) || (kind && kind !== action)) return;
      rows.push({
        action,
        studentId: student._id,
        student: student.name,
        code: student.studentCode,
        paymentId,
        actor: event.actor,
        date: event.date,
        at: event.at,
        amountPaise: amounts.amountPaise,
        method: amounts.method,
        previousPaise: event.previousPaise,
        previousMethod: event.previousMethod,
        note: event.reason || event.note,
        start: event.start,
        splits: amounts.splits,
      });
    }
    for (const w of student.waivers) record('waive', w);
    for (const p of student.payments) {
      const first = p.corrections[0];
      record(
        'collect',
        p,
        p.id,
        first
          ? {
              amountPaise: first.previousPaise,
              method: first.previousMethod,
              splits: first.previousSplits,
            }
          : p,
      );
      for (const r of p.refunds) record('refund', r, p.id);
      for (const [i, c] of p.corrections.entries()) {
        const next = p.corrections[i + 1];
        record('correct', c, p.id, { ...c, splits: next ? next.previousSplits : p.splits });
      }
    }
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || (b.at || 0) - (a.at || 0));
  const pageSize = 15,
    count = rows.length;
  page = Math.min(Math.max(parseInt(page, 10) || 1, 1), Math.ceil(count / pageSize) || 1);
  return {
    people: [...people.values()],
    page,
    pageSize,
    count,
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
  };
}
