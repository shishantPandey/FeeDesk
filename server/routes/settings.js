import { makeLogo } from '../services/logo.js';
import { check, clean } from '../validation/fields.js';

export function registerSettings(route, { admin }, branding) {
  route('put', '/settings', async (req, res) => {
    const { siteName, subtitle, displayName, logo, logoPixels } = req.body;
    check(
      logo === undefined || (logo === '' && logoPixels === undefined),
      'Choose the logo from Settings.',
    );
    const settings = {
      siteName: clean(siteName, 60),
      subtitle: clean(subtitle, 80),
      displayName: clean(displayName, 60),
    };
    const update = Object.fromEntries(
      Object.entries(settings).map(([key, value]) => ['settings.' + key, value]),
    );
    if (logoPixels !== undefined) update['settings.logo'] = await makeLogo(logoPixels);
    else if (logo === '') update['settings.logo'] = '';
    await admin.updateOne({ _id: 'admin' }, { $set: update });
    branding.logo = update['settings.logo'] ?? branding.logo;
    res.json({ settings: { ...settings, logo: branding.logo } });
  });
}
