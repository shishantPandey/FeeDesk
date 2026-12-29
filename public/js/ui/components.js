import { esc, initials } from '../core/format.js';
import { actions, can } from '../core/permissions.js';
import { state } from '../core/state.js';
import { icon } from './icons.js';

export const button = (label, action, opts = {}) =>
  actions[action] && !can(actions[action])
    ? ''
    : '<button type="button" class="button ' +
      (opts.primary ? 'primary ' : '') +
      (opts.small ? 'small ' : '') +
      (opts.extra || '') +
      '" data-action="' +
      esc(action) +
      '" ' +
      (opts.id ? 'data-id="' + esc(opts.id) + '"' : '') +
      '>' +
      (opts.icon ? icon(opts.icon) : '') +
      esc(label) +
      '</button>';
export const empty = (title, desc, action = '') =>
  '<div class="empty"><div class="empty-icon">' +
  icon('file') +
  '</div><h3>' +
  esc(title) +
  '</h3><p>' +
  esc(desc) +
  '</p>' +
  action +
  '</div>';
export const person = (s, sub, roll = s?.rollNumber) =>
  '<div class="person"><div class="avatar">' +
  initials(s?.name) +
  '</div><div><strong>' +
  esc(s?.name || 'Unknown student') +
  '</strong><small>' +
  (roll ? '<span class="roll-tag">Roll ' + esc(roll) + '</span> · ' : '') +
  esc(sub || s?.batch || s?.studentCode || '') +
  '</small></div></div>';

export function headline(title, desc, actions = '') {
  return (
    '<div class="pagehead"><div><h1>' +
    esc(title) +
    '</h1><p>' +
    esc(desc) +
    '</p></div><div class="actions">' +
    actions +
    '</div></div>'
  );
}

export function metric(label, value, desc, ico, warn = false) {
  return (
    '<div class="metric"><div class="metric-top">' +
    esc(label) +
    '<div class="metric-icon ' +
    (warn ? 'warn' : '') +
    '">' +
    icon(ico) +
    '</div></div><div class="metric-value' +
    (String(value).length > 10 ? ' wide' : '') +
    '">' +
    esc(value) +
    '</div><div class="metric-detail">' +
    esc(desc) +
    '</div></div>'
  );
}

export function tabs(items, active, action) {
  return (
    '<div class="tabs">' +
    items
      .map(
        (i) =>
          '<button class="' +
          (i === active ? 'active' : '') +
          '" data-action="' +
          action +
          '" data-id="' +
          esc(i) +
          '">' +
          esc(i) +
          '</button>',
      )
      .join('') +
    '</div>'
  );
}

export function searchbox(value, placeholder, id) {
  return (
    '<label class="searchbox">' +
    icon('search') +
    '<input id="' +
    id +
    '" value="' +
    esc(value) +
    '" placeholder="' +
    esc(placeholder) +
    '" aria-label="' +
    esc(placeholder) +
    '"></label>'
  );
}

export function pager(count, page = state.pageNo, size = 25, action = 'page') {
  const pages = Math.ceil(count / size);
  if (pages < 2) return '';
  return `<div class="pager">${page > 1 ? button('Previous', action, { id: String(page - 1), small: true }) : ''}
 <span>${page} of ${pages}</span>${page < pages ? button('Next', action, { id: String(page + 1), small: true }) : ''}</div>`;
}

export function portion(list) {
  state.pageNo = Math.min(Math.ceil(list.length / 25) || 1, state.pageNo);
  return list.slice((state.pageNo - 1) * 25, state.pageNo * 25);
}
