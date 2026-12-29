import { check } from '../validation/fields.js';
import sharp from 'sharp';

// The API accepts a fixed RGBA canvas, never a user-supplied image container,
// filename, path or URL. Only this encoder can produce a public logo.
export const logoSize = 192;
const pixelBytes = logoSize * logoSize * 4;
const prefix = 'data:image/webp;base64,';

async function encode(pixels) {
  const bytes = await sharp(pixels, { raw: { width: logoSize, height: logoSize, channels: 4 } })
    .webp({ lossless: true })
    .toBuffer();
  return prefix + bytes.toString('base64');
}

export async function makeLogo(value) {
  check(
    typeof value === 'string' && value.length === (pixelBytes / 3) * 4 && !/[^A-Za-z0-9+/]/.test(value),
    'Invalid logo pixels. Select the image again.',
  );
  return encode(Buffer.from(value, 'base64'));
}

// Older installs stored browser-generated WebP. Decode once at startup with a
// strict pixel budget. Never send the original bytes back to a browser.
export async function loadStoredLogo(value) {
  if (!value) return '';
  try {
    if (typeof value === 'string' && value.startsWith(prefix) && value.length <= 220000) {
      const bytes = Buffer.from(value.slice(prefix.length), 'base64');
      if (
        bytes.length >= 20 &&
        bytes.toString('latin1', 0, 4) === 'RIFF' &&
        bytes.readUInt32LE(4) === bytes.length - 8 &&
        bytes.toString('latin1', 8, 12) === 'WEBP'
      ) {
        const source = sharp(bytes, { limitInputPixels: logoSize * logoSize, failOn: 'warning' });
        const info = await source.metadata();
        if (
          info.format === 'webp' &&
          info.width === logoSize &&
          info.height === logoSize &&
          (info.pages ?? 1) === 1
        ) {
          const pixels = await source.ensureAlpha().raw().toBuffer();
          if (pixels.length === pixelBytes) return await encode(pixels);
        }
      }
    }
  } catch {
    // An unreadable legacy image must not break login or expose parser details.
  }
  console.warn('Skipped invalid saved logo. Choose a replacement in Settings.');
  return '';
}
