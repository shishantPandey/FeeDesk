import { adjust, collect, waive } from '../fees/payments.js';
import { feePage } from '../reports/fee-list.js';

export function registerFees(route, studentAction, { batches }, { snapshot }) {
  route('get', '/fees', async (req, res, day) => res.json(feePage(await snapshot(day), req.query)));

  studentAction('payments', async (s, body, day, actor) => {
    collect(s, await batches.findOne({ _id: s.batchId }), body, day, actor);
  });

  studentAction('waive', waive);
  for (const kind of ['refund', 'correct'])
    studentAction(kind, (s, body, day, actor) => adjust(s, kind, body, day, actor));
}
