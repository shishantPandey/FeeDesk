import { production } from '../config.js';
import { loadStoredLogo } from './logo.js';
import { randomBytes } from 'node:crypto';

export async function initializeInstitute({ admin }) {
  const setupToken = process.env.SETUP_TOKEN || randomBytes(24).toString('hex');
  const existing = await admin.findOne({ _id: 'admin' }, { projection: { 'settings.logo': 1 } });
  const logo = await loadStoredLogo(existing?.settings?.logo);
  if (!existing) {
    if (production && (!process.env.SETUP_TOKEN || process.env.SETUP_TOKEN.length < 32)) {
      console.error(
        'First production setup needs a private SETUP_TOKEN of at least 32 characters in .env.',
      );
      process.exit(1);
    }
    if (!production)
      console.log(
        '\nFirst-time admin setup. Enter this private code on the setup screen:\n' +
          setupToken +
          '\nDo not share this code. Setup is disabled once an admin exists.\n',
      );
  }

  return { setupToken, branding: { logo } };
}
