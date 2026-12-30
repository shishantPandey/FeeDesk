import { check } from './fields.js';

const teacher =
  'name username password subject phone email permissions enabled examSubjects examBatches';
const batch = 'name batchClass monthlyFee';
const change = 'submissionId rev ';
const adjustment = change + 'paymentId amount method reason';
const fields = {
  'post /setup': 'username password token',
  'post /login': 'username password studentLogin',
  'post /logout': '',
  'post /password': 'currentPassword password',
  'post /student/password': 'currentPassword password',
  'put /settings': 'siteName subtitle displayName logo logoPixels',
  'post /teachers': teacher,
  'patch /teachers/:id': teacher,
  'delete /teachers/:id': '',
  'post /batches': batch,
  'patch /batches/:id': batch,
  'delete /batches/:id': '',
  'post /students':
    'submissionId name phone guardian joiningDate batchId batchFeePaise customFee password',
  'patch /students/:id/login': 'action password revision',
  'patch /students/:id': change + 'name guardian phone customFee batch joiningDate',
  'post /students/:id/transfer': change + 'batchId batchFeePaise rate keepCustom',
  'post /students/:id/archive': change,
  'post /students/:id/payments': change + 'amount method note starts totalPaise ratePaise mode',
  'post /students/:id/waive': change + 'start amount reason',
  'post /students/:id/refund': adjustment,
  'post /students/:id/correct': adjustment,
};

function validValue(key, value) {
  if (['permissions', 'starts', 'examSubjects', 'examBatches'].includes(key))
    return Array.isArray(value) && value.every((x) => typeof x === 'string');
  if (key === 'enabled' || key === 'keepCustom') return typeof value === 'boolean';
  if (['rev', 'batchFeePaise', 'ratePaise', 'totalPaise'].includes(key))
    return Number.isSafeInteger(value) && value >= 0;
  if (key === 'customFee' && value === null) return true;
  if (['amount', 'monthlyFee', 'customFee'].includes(key) && typeof value === 'number')
    return Number.isFinite(value);
  return typeof value === 'string' && !value.includes('\0');
}

// Reject unexpected keys and object-valued fields before any domain code or query.
export function validateForm(route, body) {
  const allowed = fields[route]?.trim().split(' ');
  check(allowed && body && typeof body === 'object' && !Array.isArray(body), 'A JSON form is required.');
  for (const [key, value] of Object.entries(body)) {
    check(key && allowed.includes(key) && validValue(key, value), 'Invalid form field.');
  }
}
