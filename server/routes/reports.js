import { validDate } from '../fees/dates.js';
import { feeActivity } from '../reports/activity.js';
import { report } from '../reports/financial.js';
import { check } from '../validation/fields.js';

export function registerReports(route, { snapshot }) {
  route('get', '/reports', async (req, res, day) => {
    const { from, to } = req.query;
    check(validDate(from) && validDate(to) && from <= to, 'Choose a valid start and end date.');
    res.json(report((await snapshot(day)).list, day, from, to));
  });

  // Admin only. No teacher permission grants access to the staff activity log.
  route('get', '/reports/activity', async (req, res, day) => {
    const { from, to } = req.query;
    check(validDate(from) && validDate(to) && from <= to, 'Choose a valid start and end date.');
    res.json(feeActivity((await snapshot(day)).list, req.query));
  });
}
