import { api } from '../core/api.js';
import { $ } from '../core/dom.js';
import { isAdmin } from '../core/permissions.js';
import { state } from '../core/state.js';
import { accountLabel, brand, defaults, setBranding } from '../ui/branding.js';
import { button, headline } from '../ui/components.js';
import { field } from '../ui/fields.js';
import { logoSize, prepareLogo } from '../ui/logo.js';

function settingsPreview(settings) {
  return brand(settings) + accountLabel(settings);
}

export function settingsPage() {
  const min = isAdmin() ? state.passwordPolicy.admin : state.passwordPolicy.teacher;
  return (
    (isAdmin() ? brandingPage() : headline('Settings', 'Signed in as ' + state.data.user.username)) +
    `<form class="panel password-panel" id="password-form"><div class="dialog-body"><h2>Change password</h2>
 ${field('currentPassword', 'Current password', '', 'type="password" required maxlength="128" autocomplete="current-password"')}
 ${field('password', 'New password', '', 'type="password" required minlength="' + min + '" maxlength="128" autocomplete="new-password"', 'At least ' + min + ' characters. Longer passwords are safer.')}
 <div class="error-box" id="password-error" role="alert" hidden></div></div>
 <div class="dialog-actions"><button class="button primary" type="submit">Change password</button></div></form>`
  );
}

function brandingPage() {
  return (
    headline('Settings', 'Leave a field blank to use its default. Your login username stays the same.') +
    `<div class="section-grid settings-grid"><form class="panel" id="settings-form">
    <div class="dialog-body">
    ${field('siteName', 'Website name', state.branding.siteName || '', 'maxlength="60" placeholder="FeeDesk"')}
    ${field('subtitle', 'Subtitle', state.branding.subtitle || '', 'maxlength="80" placeholder="Coaching manager"')}
    ${field('displayName', 'Administrator display name', state.branding.displayName || '', 'maxlength="60" placeholder="Administrator"')}
    <div class="field"><label for="site-logo">Website logo</label>
    <input id="site-logo" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="logo-help">
    <small id="logo-help">For a sharp, uncropped logo, use a 512 × 512 px transparent PNG with a small margin around the design. PNG, JPG or WebP up to 5 MB and 16 megapixels.</small></div>
    ${button('Remove logo', 'remove-logo', { small: true })}
    <div id="form-error" role="alert" class="error-box" hidden></div></div>
    <div class="dialog-actions">${button('Restore defaults', 'reset-settings')}<button class="button primary" type="submit">Save settings</button></div>
    </form><section class="panel cycle-note"><h2>Live preview</h2>
    <div id="brand-preview">${settingsPreview(state.branding)}</div></section></div>`
  );
}

const logoChanges = new WeakMap();

function readSettings(form) {
  return Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
}

export function previewSettings(form) {
  form.querySelector('#form-error').hidden = true;
  $('#brand-preview').innerHTML = settingsPreview({
    ...readSettings(form),
    logo: logoChanges.get(form)?.preview ?? state.branding.logo,
  });
}

export async function onLogoChange(e) {
  if (e.target.id !== 'site-logo') return;
  const input = e.target,
    form = input.form,
    file = input.files[0];
  if (!file) return;
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = input.disabled = true;
  const job = {};
  logoChanges.set(form, job);
  try {
    const change = await prepareLogo(file);
    if (!form.isConnected || logoChanges.get(form) !== job) return;
    logoChanges.set(form, change);
    previewSettings(form);
  } catch {
    if (!form.isConnected || logoChanges.get(form) !== job) return;
    input.value = '';
    logoChanges.delete(form);
    previewSettings(form);
    const error = form.querySelector('#form-error');
    error.textContent =
      'Choose a readable PNG, JPG or WebP up to 5 MB and 16 megapixels with a matching file extension.';
    error.hidden = false;
  } finally {
    submit.disabled = input.disabled = false;
  }
}

export function resetBranding(action) {
  const form = $('#settings-form');
  if (action === 'reset-settings')
    for (const key of Object.keys(defaults)) form.elements[key].value = '';
  logoChanges.set(form, { preview: '', payload: { logo: '' } });
  $('#site-logo').value = '';
  previewSettings(form);
}

export async function saveSettings(form) {
  if (!state.data.settings || state.data.logoCanvasSize !== logoSize)
    throw Error('Restart FeeDesk with npm start and reload this page to enable saving settings.');
  const result = await api('/settings', 'PUT', {
    ...readSettings(form),
    ...logoChanges.get(form)?.payload,
  });
  state.data.settings = result.settings;
  setBranding(result.settings);
}
