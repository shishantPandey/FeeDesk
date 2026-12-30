import { credentials } from '../auth/passwords.js';
import { permissions } from '../auth/permissions.js';
import { lookup, objectId } from '../db/records.js';
import { check, clean, contact, validateStaffUsername } from '../validation/fields.js';
import { randomBytes } from 'node:crypto';

export function registerTeachers(route, { admin, teachers, subjects, batches }) {
  async function teacherFields(req, old = {}) {
    const body = req.body;
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    check(
      /^[a-z0-9_.-]{3,40}$/.test(username),
      'Use 3–40 letters, digits, periods, underscores or hyphens for the username.',
    );
    validateStaffUsername(username);
    check(
      !(await admin.findOne({ username })) &&
        !(await teachers.findOne({ username, ...(old._id ? { _id: { $ne: old._id } } : {}) })),
      'Username already taken.',
      409,
    );
    const rights = body.permissions ?? old.permissions ?? [];
    check(
      Array.isArray(rights) &&
        rights.every((k) => typeof k === 'string' && Object.hasOwn(permissions, k)),
      'Invalid permissions.',
    );
    check(
      req.auth.isAdmin || (!rights.length && !body.role && body.enabled === undefined),
      'Only admins can set access.',
      403,
    );
    async function scope(key, collection) {
      if (body[key] === undefined) return old[key] || [];
      check(req.auth.isAdmin, 'Only admins can assign examination scope.', 403);
      const ids = [...new Set(body[key])];
      if (ids.includes('*')) return ['*'];
      check(
        (await collection.countDocuments({ _id: { $in: ids.map(objectId) } })) === ids.length,
        'Invalid examination scope.',
      );
      return ids;
    }
    const enabled = body.enabled ?? old.enabled ?? true;
    check(typeof enabled === 'boolean', 'Invalid access setting.');
    const changes =
      !old.passwordHash || body.password
        ? await credentials(body.password)
        : enabled !== old.enabled
          ? { version: randomBytes(16).toString('hex') }
          : {};

    const email = clean(body.email, 100);
    check(
      !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
      'Enter a valid email address or leave it empty.',
    );
    return {
      username,
      examSubjects: await scope('examSubjects', subjects),
      examBatches: await scope('examBatches', batches),
      enabled,
      permissions: [...new Set(rights)],
      ...changes,
      ...contact(body),
      subject: clean(body.subject, 80),
      email,
    };
  }

  route('post', '/teachers', async (req, res) => {
    const r = await teachers.insertOne({ ...(await teacherFields(req)), createdAt: new Date() });
    res.status(201).json({ id: r.insertedId });
  });

  route('patch', '/teachers/:id', async (req, res) => {
    const r = await teachers.updateOne(
      { _id: objectId(req.params.id) },
      { $set: await teacherFields(req, await lookup(teachers, req.params.id)) },
    );
    check(r.matchedCount, 'Teacher not found.', 404);
    res.json({ ok: true });
  });

  route('delete', '/teachers/:id', async (req, res) => {
    const r = await teachers.deleteOne({ _id: objectId(req.params.id) });
    check(r.deletedCount, 'Teacher not found.', 404);
    res.json({ ok: true });
  });
}
