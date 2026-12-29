import { esc, initials } from '../core/format.js';
import { isAdmin } from '../core/permissions.js';
import { state } from '../core/state.js';

export const defaults = {
  siteName: 'FeeDesk',
  subtitle: 'Coaching manager',
  displayName: 'Administrator',
};

export function setBranding(settings = {}) {
  state.branding = settings;
  document.title =
    (settings.siteName || defaults.siteName) + ' — ' + (settings.subtitle || 'Coaching fee manager');
}

export function brand(settings = state.branding) {
  const name = settings.siteName || defaults.siteName;
  const mark = settings.logo
    ? `<img class="site-logo" src="${esc(settings.logo)}" alt="">`
    : `<div class="brand-mark">${esc(Array.from(name)[0].toUpperCase())}</div>`;
  return `<div class="brand">${mark}<div class="brand-name"><span class="brand-title${name.length > 12 ? ' extended' : ''}">${esc(name)}</span><small>${esc(settings.subtitle || defaults.subtitle)}</small></div></div>`;
}

export function accountLabel(settings) {
  const name = !isAdmin() ? state.data.user.name : settings.displayName || defaults.displayName;
  return `<div class="user"><div class="avatar">${initials(name)}</div><div><strong>${esc(name)}</strong><small>${isAdmin() ? 'Admin' : 'Teacher'} account</small></div></div>`;
}
