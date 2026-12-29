import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { validateForm } from '../server/validation/forms.js';
import { makeLogo, loadStoredLogo, logoSize } from '../server/services/logo.js';

test('forms accept only named fields and expected value types', () => {
  for (const [route, body] of [
    ['post /login', { username: { value: 'teacher' } }],
    ['post /students', { guardian: ['Parent'] }],
    ['post /teachers', { permissions: [{ name: 'payments' }] }],
    ['post /students/:id/payments', { actor: 'admin' }],
    ['post /students/:id/payments', { starts: [['2025-01-01']] }],
    ['patch /teachers/:id', { enabled: 'false' }],
    ['put /settings', { 'settings.siteName': 'nested' }],
    ['put /settings', { constructor: 'unexpected' }],
    ['put /settings', { siteName: 'Test\0Name' }],
    ['put /settings', []],
  ])
    assert.throws(() => validateForm(route, body), { status: 400 });
  validateForm('post /students', { name: "O'Brien & Sons", customFee: null });
  validateForm('post /teachers', { permissions: ['payments'], enabled: false });
});

test('logo API accepts only an exact RGBA canvas and produces a static, lossless WebP', async () => {
  const pixels = Buffer.alloc(logoSize * logoSize * 4, 255);
  pixels[0] = 24;
  pixels[1] = 150;
  for (const invalid of [
    null,
    {},
    'file.png',
    'data:image/webp;base64,',
    pixels.subarray(4).toString('base64'),
    '!'.repeat(196608),
  ])
    await assert.rejects(makeLogo(invalid), { status: 400 });
  const url = await makeLogo(pixels.toString('base64'));
  const image = sharp(Buffer.from(url.split(',')[1], 'base64'));
  const info = await image.metadata();
  assert.equal(info.format, 'webp');
  assert.equal(info.width, logoSize);
  assert.equal(info.height, logoSize);
  assert.equal(info.pages ?? 1, 1);
  assert.deepEqual(await image.ensureAlpha().raw().toBuffer(), pixels);
});

test('stored logos are rebuilt without legacy metadata and invalid sizes are skipped', async () => {
  const dataURI = (bytes) => 'data:image/webp;base64,' + bytes.toString('base64');
  const fixture = (side) =>
    sharp({ create: { width: side, height: side, channels: 4, background: '#194b40' } })
      .withMetadata()
      .webp()
      .toBuffer();
  const original = await fixture(logoSize);
  const rebuilt = await loadStoredLogo(dataURI(original));
  assert.ok(rebuilt.startsWith('data:image/webp;base64,'));
  const info = await sharp(Buffer.from(rebuilt.split(',')[1], 'base64')).metadata();
  assert.ok(!info.exif && !info.xmp && !info.icc);
  assert.equal(await loadStoredLogo(dataURI(await fixture(logoSize + 1))), '');
  assert.equal(await loadStoredLogo(dataURI(original.subarray(0, 20))), '');
});
