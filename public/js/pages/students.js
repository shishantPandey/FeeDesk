import { profilePath } from '../core/router.js';
import { $ } from "../core/dom.js";
import { countText, date, esc, money } from "../core/format.js";
import { can, isAdmin } from "../core/permissions.js";
import { byId, state, student } from "../core/state.js";
import { activeFee } from "../fees/display.js";
import {
  button,
  empty,
  headline,
  pager,
  person,
  portion,
  tabs,
} from "../ui/components.js";
import { modalForm, openModal } from "../ui/dialogs.js";
import { batchSelect, field, moneyInput } from "../ui/fields.js";
import {
  rosterFilters,
  rosterMatch,
  rosterOrder,
} from "../ui/roster-filters.js";

export function studentRows() {
  let q = state.studentSearch.trim().toLowerCase();
  return state.data.students
    .filter(
      (s) =>
        rosterMatch(s, "student") &&
        (
          s.name +
          " " +
          s.studentCode +
          " " +
          s.batch +
          " " +
          s.phone +
          " " +
          s.guardian
        )
          .toLowerCase()
          .includes(q) &&
        (state.studentFilter === "All" ||
          (state.studentFilter === "Archived"
            ? !!s.archivedAt
            : !s.archivedAt)),
    )
    .sort(rosterOrder);
}

export function studentTable(list) {
  if (!list.length)
    return empty(
      "No students found",
      "Check the batch, roll number or search, or add a student.",
      button("Add student", "add-student", { icon: "plus", primary: true }),
    );
  return (
    '<div class="table-scroll student-table"><table><thead><tr><th>Student</th><th>Batch</th><th>Joining date</th><th>Monthly fee</th><th>Total due</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
    list
      .map(
        (s) =>
          "<tr><td>" +
          person(s, s.studentCode) +
          "</td><td>" +
          esc(s.batch || "—") +
          "</td><td>" +
          date(s.joiningDate) +
          '</td><td class="money">' +
          activeFee(s) +
          '</td><td class="money ' +
          (s.total > 0 ? "balance" : "") +
          '">' +
          (can("fees") ? money(s.total) : "—") +
          '</td><td><span class="status ' +
          (s.archivedAt ? "" : "active") +
          '">' +
          (s.archivedAt ? "Archived" : "Active") +
          "</span></td><td>" +
          (!s.archivedAt || s.total
            ? button("Collect", "pay", {
                id: s._id,
                small: true,
                primary: true,
              }) + " "
            : "") +
          '<a class="button small profile-link" href="' + profilePath(s._id) + '" data-route>View details</a>' +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}

export function studentsPage() {
  return (
    headline(
      "Students",
      can("fees")
        ? "Manage student details and view each student’s fee history."
        : "Find students by batch, roll number or name.",
      button("Add student", "add-student", { icon: "plus", primary: true }),
    ) +
    '<section class="panel"><div class="toolbar">' +
    rosterFilters("student", state.studentSearch) +
    tabs(["Active", "Archived", "All"], state.studentFilter, "student-filter") +
    '</div><div id="student-results">' +
    studentTable(portion(studentRows())) +
    '</div><div class="panel-foot" id="result-count">' +
    countText(studentRows().length, "student") +
    pager(studentRows().length) +
    "</div></section>"
  );
}

function rateFields(s) {
  const custom = s?.customFeePaise != null;
  return `<div class="full rate-options">
 <div class="rate-summary"><span>Batch fee</span><strong id="batch-rate">—</strong></div>
 <label class="tick"><input type="checkbox" id="custom-toggle" ${custom ? "checked" : ""}> Set custom monthly fee</label>
 <div id="rate-field" ${custom ? "" : "hidden"}>
 ${field("customFee", "Custom monthly fee (₹)", custom ? s.customFeePaise / 100 : "", moneyInput(7) + ' placeholder="Enter amount"')}
 </div><div id="rate-info" aria-live="polite"></div>
 <small>${s ? "Changes start with the next unbilled month. Use a waiver to reduce an existing bill." : "This rate applies from the joining date, including backdated periods."}</small></div>`;
}

export function ratePreview() {
  const form = $("#modal-form");
  if (!form || !$("#custom-toggle")) return;
  const s = student(form.dataset.id);
  const batch = byId(state.data.batches, s?.batchId || $("#f-batchId")?.value);
  const checked = $("#custom-toggle").checked,
    input = $("#f-customFee");
  $("#rate-field").hidden = !checked;
  input.disabled = !checked;
  input.required = checked;
  $("#batch-rate").textContent = batch
    ? money(batch.monthlyFeePaise)
    : "Select a batch";
  const standard = batch?.monthlyFeePaise || 0;
  const rate = checked ? Math.round(parseFloat(input.value) * 100) : standard;
  input.setCustomValidity(
    checked && batch && rate > standard && rate !== s?.customFeePaise
      ? "Enter a fee up to " + money(standard)
      : "",
  );
  $("#rate-info").textContent =
    !batch || !Number.isFinite(rate)
      ? ""
      : `Monthly fee ${money(rate)} · Discount ${money(Math.max(0, standard - rate))}`;
}

export function studentForm(id) {
  const s = id ? (state.profile?._id === id ? state.profile : student(id)) : null;
  if (!s && !state.data.batches.length) {
    openModal(
      "Add student",
      empty(
        "Create a batch first",
        "Students need a batch to calculate their monthly fee.",
        button("Create batch", "add-batch", { primary: true }),
      ),
    );
    return;
  }
  modalForm(
    s ? "Edit student" : "Add student",
    "student",
    id,
    field(
      "name",
      "Full name",
      s?.name || "",
      'required maxlength="120" placeholder="Student name"',
      "",
      true,
    ) +
      field(
        "guardian",
        "Parent / guardian (optional)",
        s?.guardian || "",
        'maxlength="120"',
      ) +
      field(
        "phone",
        "Phone number (optional)",
        s?.phone || "",
        'type="tel" maxlength="30"',
      ) +
      (!s && isAdmin()
        ? field(
            "password",
            "Student password (optional)",
            "",
            `type="password" minlength="${state.passwordPolicy.student}" maxlength="128" autocomplete="new-password"`,
            "Leave empty to use the student ID as the password.",
            true,
          )
        : "") +
      (s
        ? field("batch", "Batch", s.batch, "readonly") +
          field("joiningDate", "Joining date", s.joiningDate, "readonly")
        : batchSelect() +
          field(
            "joiningDate",
            "Joining date",
            state.data.today,
            `type="date" min="1900-01-01" max="${state.data.today}" required`,
            "Each month starts on this day.",
            true,
          )) +
      (s?.archivedAt ? "" : rateFields(s)),
    s ? "Save changes" : "Add student",
  );
  if (!s && state.page === "students" && state.roster.student.batchId)
    $("#f-batchId").value = state.roster.student.batchId;
  ratePreview();
}

export function transferForm(s) {
  const choices =
    s.customFeePaise == null
      ? ""
      : `<div class="full"><label class="tick"><input type="radio" name="rate" value="batch" checked>Use new batch fee</label>
 <label class="tick"><input type="radio" name="rate" value="keep">Keep custom fee of ${money(s.customFeePaise)}</label></div>`;
  modalForm(
    "Transfer student",
    "transfer",
    s._id,
    `<div class="full">${person(s, s.batch + " · " + money(s.monthlyFeePaise) + " monthly")}</div>` +
      (state.data.batches.length > 1
        ? batchSelect(s.batchId)
        : '<div class="full notice">Create another batch before transferring this student.</div>') +
      choices +
      '<div class="full notice">New pricing starts with the next unbilled period. Existing dues, advances and the original joining day stay unchanged.</div>',
    "Transfer student",
  );
  if (state.data.batches.length < 2)
    $('#modal-form [type="submit"]').disabled = true;
}
