import { examPermissions } from '../exams/config.js';
import { permissions } from '../auth/permissions.js';
import { logoSize } from '../services/logo.js';

export function registerOverview(route, { admin, subjects }, { snapshot }, branding) {
  route('get', '/data', async (req, res, day) => {
    const { user, can, isAdmin } = req.auth;
    const account = isAdmin
      ? req.auth.account
      : await admin.findOne(
          { _id: 'admin' },
          { projection: { 'settings.siteName': 1, 'settings.subtitle': 1 } },
        );
    const data = (await snapshot(day)).data;
    const settings = { ...account?.settings, logo: branding.logo };
    if (isAdmin)
      return res.json({
        ...data,
        user,
        settings,
        permissions,
        examPermissions,
        examSubjects: await subjects
          .find({}, { projection: { name: 1, classNo: 1 } })
          .sort({ name: 1 })
          .toArray(),
        logoCanvasSize: logoSize,
      });
    const { siteName, subtitle, logo } = settings;
    res.json({
      user,
      today: day,
      settings: { siteName, subtitle, logo },
      teachers: [],
      batches: can('students') || can('addStudent') || can('batches') ? data.batches : [],
      students: !can('students')
        ? []
        : can('fees')
          ? data.students
          : data.students.map(({ total, ...student }) => student),
      ...(can('totals')
        ? { metrics: data.metrics, recent: data.recent.map(({ actor, ...entry }) => entry) }
        : {}),
    });
  });
}
