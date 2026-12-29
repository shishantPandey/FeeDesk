import { prepareStudentAccount, saveStudentAccount } from '../auth/student-accounts.js';
import { hash } from '../auth/passwords.js';
import { lookup } from '../db/records.js';
import { validDate } from '../fees/dates.js';
import {
  accrue,
  batchOf,
  customRate,
  initialize,
  transfer,
  upcoming,
  viewCycle,
} from '../fees/ledger.js';
import { studentProfile } from '../reports/student-profile.js';
import { profile } from '../reports/overview.js';
import { conflict, submission } from '../services/student-actions.js';
import { check, clean, contact } from '../validation/fields.js';
import { randomBytes } from 'node:crypto';

const studentFields = (body) => ({
  ...contact(body),
  guardian: clean(body.guardian),
});

export function registerStudents(
  route,
  studentAction,
  { students, batches, studentAccounts },
  { batchMap },
  { nextRoll, rememberRoll },
) {
  route('post', '/students', async (req, res, day) => {
    const body = req.body;

    check(
      req.auth.isAdmin || body.password === undefined,
      'Only administrators can set student passwords.',
      403,
    );

    const { password, ...admissionData } = body;

    const admissionId = submission(body);

    const admissionHash = hash(JSON.stringify(admissionData));
    const old = await students.findOne(
      { admissionId },
      {
        projection: {
          admissionHash: 1,
          rollNumber: 1,
          studentCode: 1,
        },
      },
    );
    if (old) {
      check(old.admissionHash === admissionHash, conflict, 409);

      const existingAccount = await studentAccounts.findOne(
        { _id: old._id },
        { projection: { _id: 1 } },
      );

      if (!existingAccount) {
        const account = await prepareStudentAccount(old.studentCode, password);

        await saveStudentAccount(studentAccounts, old._id, account);
      }

      return res.json({
        id: old._id,
        replayed: true,
        rollNumber: old.rollNumber,
      });
    }
    const { joiningDate } = body;
    check(
      validDate(joiningDate) && joiningDate <= day,
      'Choose a joining date from 1900 through today.',
    );
    const batch = await lookup(batches, body.batchId);
    check(
      body.batchFeePaise === undefined || batch.monthlyFeePaise === body.batchFeePaise,
      'The batch fee has changed. Refresh the page.',
      409,
    );
    const studentCode = 'ST-' + randomBytes(6).toString('hex').toUpperCase();
    const account = await prepareStudentAccount(studentCode, password);
    const s = initialize({
      ...studentFields(body),
      studentCode,
      rollNumber: nextRoll(batch._id),
      joiningDate,
      admissionId,
      admissionHash,
      createdAt: new Date(),
      archivedAt: null,
      batchId: batch._id,
      batch: batch.name,
      monthlyFeePaise: batch.monthlyFeePaise,
      customFeePaise: customRate(body.customFee, batch),
    });
    accrue(s, batch, day);

    const r = await students.insertOne(s);

    rememberRoll(s.batchId, s.rollNumber);

    await saveStudentAccount(studentAccounts, r.insertedId, account);

    res.status(201).json({
      id: r.insertedId,
      rollNumber: s.rollNumber,
    });
  });

  route('get', '/students/:id', async (req, res, day) => {
    const s = await lookup(students, req.params.id),
      map = await batchMap();
    const months = Math.min(Math.max(Number.parseInt(req.query.months, 10) || 12, 1), 120);
    if (!req.auth.can('fees') && !req.query.tab) return res.json({ ...profile(s, map), today: day });
    if (!req.auth.isAdmin) {
      for (const entry of [...s.waivers, ...s.payments]) {
        delete entry.actor;
        for (const change of [...(entry.refunds || []), ...(entry.corrections || [])])
          delete change.actor;
      }
    }
    if (req.query.tab) {
      return res.json(studentProfile(s, map, req.auth, day, req.query));
    }
    res.json({
      ...profile(s, map),
      transfers: s.transfers,
      payments: s.payments,
      waivers: s.waivers,
      cycles: s.ledger.map((c) => viewCycle(s, c, day)),
      future: upcoming(s, batchOf(s, map), day, months).map((c) => viewCycle(s, c, day)),
      today: day,
    });
  });

  studentAction('edit', async (s, body) => {
    Object.assign(s, studentFields(body));
    if (!s.archivedAt && Object.hasOwn(body, 'customFee')) {
      const batch = await lookup(batches, String(s.batchId));
      s.customFeePaise = customRate(body.customFee, batch, s.customFeePaise);
    }
  });

  studentAction('transfer', async (s, body, day) => {
    const to = await lookup(batches, body.batchId);
    check(
      body.batchFeePaise === undefined || body.batchFeePaise === to.monthlyFeePaise,
      'The new batch fee has changed. Refresh the page.',
      409,
    );
    transfer(
      s,
      await batches.findOne({ _id: s.batchId }),
      to,
      body.keepCustom === true,
      day,
      nextRoll(to._id),
    );
  });

  studentAction('archive', (s, body, day) => {
    check(!s.archivedAt, 'This student is already archived.', 409);
    s.archivedAt = day;
    s.nextDue = null;
  });
}
