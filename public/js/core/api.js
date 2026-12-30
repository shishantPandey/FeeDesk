import { showAuth } from '../pages/login.js';
import { setBranding } from '../ui/branding.js';
import { closeModal } from '../ui/dialogs.js';
import { byId, state } from './state.js';

export async function api(path, method = 'GET', payload, signal) {
  const response = await fetch('/api' + path, {
    method,
    signal,
    headers: { 'Content-Type': 'application/json', 'X-FeeDesk': '1' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const result = await response.json().catch(() => {
    throw Error('Server response could not be read.');
  });
  if (!response.ok) {
    if (response.status === 401 && path != '/login') {
      closeModal();
      showAuth(false);
    }
    throw Object.assign(Error(result.error || 'Request failed.'), { status: response.status });
  }
  return result;
}

export async function refresh() {
  const token = ++state.refreshToken;
  const data = await api('/data');
  if (!data.user) throw Error('Restart the FeeDesk server to load the updated application.');
  if (token !== state.refreshToken) return false;
  state.data = data;
  setBranding(data.settings);
  for (const [scope, f] of Object.entries(state.roster)) {
    if (f.batchId && !byId(data.batches, f.batchId)) state.roster[scope] = {};
  }
  state.studentById = new Map(data.students.map((s) => [s._id, s]));
  return true;
}

export async function loadDetail(id, months = 12) {
  const token = ++state.detailToken;
  const data = await api('/students/' + id + '?months=' + months);
  if (token !== state.detailToken || !state.data) throw Object.assign(Error(), { cancelled: true });
  state.detail = data;
  return data;
}
