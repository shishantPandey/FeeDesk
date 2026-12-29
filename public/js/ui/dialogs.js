import { $, body, modal, toast } from '../core/dom.js';
import { esc } from '../core/format.js';
import { state } from '../core/state.js';
import { button } from './components.js';
import { icon } from './icons.js';

let toastTimer;

export function notify(message, error = false) {
  toast.textContent = message;
  toast.className = 'toast' + (error ? ' error' : '');
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), error ? 4500 : 2200);
}

export function openModal(title, content, actions = '') {
  modal.classList.toggle('long-title', String(title).length > 45);
  body.innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(title) +
    '</h2><button class="close" data-action="close" aria-label="Close">' +
    icon('x') +
    '</button></div>' +
    content +
    actions;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}

export function closeModal() {
  if (modal.open) modal.close();
  body.replaceChildren();
  state.detail = null;
  ++state.detailToken;
}

export function modalForm(title, type, id, fields, submitLabel, extra = '') {
  openModal(
    title,
    '<form id="modal-form" data-type="' +
      type +
      '" data-id="' +
      esc(id || '') +
      '"><div class="dialog-body"><div class="form-grid">' +
      fields +
      '</div><div id="form-error" class="error-box" hidden></div></div><div class="dialog-actions">' +
      extra +
      button('Cancel', 'close') +
      '<button type="submit" class="button primary">' +
      esc(submitLabel) +
      '</button></div></form>',
  );
}

export function confirmAction(title, message, action, id) {
  openModal(
    title,
    '<div class="dialog-body"><p>' +
      esc(message) +
      '</p><div id="form-error" class="error-box" hidden></div></div>',
    '<div class="dialog-actions">' +
      button('Cancel', 'close') +
      button('Confirm', action, { id, extra: 'danger' }) +
      '</div>',
  );
}

export function inlineError(error) {
  const area = modal.open ? body.querySelector('#form-error') : $('#auth-error');
  if (area) {
    area.hidden = false;
    area.textContent = error.message;
    area.scrollIntoView({ block: 'nearest' });
  } else if (modal.open) {
    const box = document.createElement('div');
    box.className = 'error-box';
    box.textContent = error.message;
    body.querySelector('.dialog-head').after(box);
  } else notify(error.message, true);
}

export function cancelDialog(e) {
  e.preventDefault();
  if (!state.saving) closeModal();
}
