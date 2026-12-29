import { passwordPolicy } from '../config.js';
import { check } from '../validation/fields.js';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
export const hash = (x) => createHash('sha256').update(x).digest('hex');
export const safeEqual = (a, b) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));

async function passwordHash(password, salt) {
  return (await scrypt(password, salt, 64)).toString('hex');
}

export async function verifyPassword(password, account) {
  if (typeof password !== 'string' || password.length > 128) return false;
  // Keep the same password hashing work for an unknown username.
  const candidate = await passwordHash(password, account?.salt || '0'.repeat(32));
  return !!account && safeEqual(candidate, account.passwordHash);
}

export async function credentials(password, min = passwordPolicy.teacher) {
  check(
    typeof password === 'string' && password.trim().length >= min && password.length <= 128,
    'Use a password of ' + min + '–128 characters.',
  );
  const salt = randomBytes(16).toString('hex');
  return {
    salt,
    passwordHash: await passwordHash(password, salt),
    version: randomBytes(16).toString('hex'),
  };
}
