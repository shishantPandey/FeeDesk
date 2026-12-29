import { production } from '../config.js';
import { hash } from './passwords.js';
import { effectivePermissions } from './permissions.js';
import { randomBytes } from 'node:crypto';

const getCookie = (req) =>
  (req.headers.cookie || '')
    .split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith('feedesk_session='))
    ?.slice(16) || '';
const cookieOpts = {
  httpOnly: true,
  secure: production,
  sameSite: 'strict',
  path: '/',
  maxAge: 1000 * 60 * 60 * 12,
};

export function createSessions({ sessions, admin, teachers }) {
  async function createSession(res, account) {
    const token = randomBytes(32).toString('hex');
    await sessions.insertOne({
      accountId: account._id,
      version: account.version,
      _id: hash('account:' + token),
      expiresAt: new Date(Date.now() + cookieOpts.maxAge),
    });
    res.cookie('feedesk_session', token, cookieOpts);
  }

  async function sessionFor(req) {
    const token = getCookie(req);
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const session = await sessions.findOne({
      _id: hash('account:' + token),
      expiresAt: { $gt: new Date() },
    });
    if (!session?.accountId) return null;
    const isAdmin = session.accountId === 'admin';
    const account = await (isAdmin ? admin : teachers).findOne(
      { _id: session.accountId },
      { projection: { 'settings.logo': 0 } },
    );
    if (!account || account.enabled === false || (session.version ?? null) !== (account.version ?? null))
      return null;
    const rights = effectivePermissions(account);
    return {
      account,
      isAdmin,
      can: (k) => isAdmin || rights.has(k),
      user: {
        role: isAdmin ? 'admin' : 'teacher',
        name: account.name,
        username: account.username,
        permissions: [...rights],
      },
    };
  }

  async function endSession(req, res) {
    const token = getCookie(req);
    if (token) await sessions.deleteOne({ _id: hash('account:' + token) });
    res.clearCookie('feedesk_session', {
      httpOnly: true,
      secure: production,
      sameSite: 'strict',
      path: '/',
    });
  }

  return { createSession, sessionFor, endSession };
}
