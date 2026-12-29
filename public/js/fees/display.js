import { date, esc, money, period } from "../core/format.js";
import { isAdmin } from "../core/permissions.js";
import { button, person } from "../ui/components.js";
import { state } from "../core/state.js";
import { defaults } from "../ui/branding.js";

const status = (c) =>
  '<span class="status ' +
  esc(c.status.toLowerCase()) +
  '">' +
  esc(
    c.status === "Future"
      ? "Not due yet"
      : !c.amountPaise
        ? "No fee"
        : c.status === "Paid" && c.waivedPaise
          ? "Settled"
          : c.status,
  ) +
  (c.paidPaise > 0 && balance(c) > 0 ? " · Part paid" : "") +
  "</span>";
export const balance = (c) => c.balancePaise;
export const activeFee = (s) =>
  money(s.monthlyFeePaise) +
  (s.customFeePaise != null
    ? '<small class="custom-rate">Custom rate</small>'
    : "");
const feeKey = (c) => c.studentId + "|" + c.start;
export const sumBy = (items, fn) => items.reduce((n, x) => n + fn(x), 0);
export const remaining = (p) =>
  p.amountPaise - sumBy(p.refunds, (r) => r.amountPaise);
export const summaryLine = (
  s,
  label,
  value,
) => `<div class="summary-line">${person(s, s.studentCode + " · " + s.batch)}
 <div><small>${esc(label)}</small><strong>${esc(value)}</strong></div></div>`;

export function periodCard(c) {
  return `<article class="history-entry"><div class="history-row"><strong>${period(c)}</strong>${status(c)}</div>
 <p class="muted">${esc(c.batch)} · Fee ${money(c.amountPaise)} · Paid ${money(c.paidPaise)}${c.waivedPaise ? " · Waived " + money(c.waivedPaise) : ""}</p>
 <div class="history-row"><b>Balance ${money(c.balancePaise)}</b>
 <div class="actions">${
   c.balancePaise > 0
     ? (c.status === "Due"
         ? button("Waive", "waive", { id: feeKey(c), small: true })
         : "") +
       button("Collect", "pay", { id: feeKey(c), small: true, primary: true })
     : ""
 }</div></div></article>`;
}

export function splitText(splits) {
  return splits
    .map((x) => date(x.start) + " · " + money(x.amountPaise))
    .join(" / ");
}

export function actorName(actor) {
  if (!actor) return "Not recorded";

  let name = actor.name;
  let username = actor.username;

  if (actor.id === "admin") {
    name = state.branding.displayName || defaults.displayName;
    username = state.data?.user?.username || username;
  } else {
    const teacher = state.data?.teachers?.find(
      (t) => String(t._id) === actor.id,
    );

    if (teacher) {
      name = teacher.name;
      username = teacher.username;
    }
  }

  return `${name} (@${username})`;
}
export const actorLine = (action, entry) =>
  isAdmin()
    ? `<p class="actor-line">${entry.actor ? action + " by " + esc(actorName(entry.actor)) : "Staff member not recorded"}</p>`
    : "";
