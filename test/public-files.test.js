import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import test from 'node:test';
import express from 'express';
import { servePublicFiles } from '../server/http/public-files.js';

test('the browser can load the app, its modules and styles without exposing server files', async (t) => {
  const app = express();
  servePublicFiles(app);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const site = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(site);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<script type="module" src="\/app\.js">/);

  const files = await readdir(new URL('../public/', import.meta.url), { recursive: true });
  for (const file of files) {
    if (!/\.(js|css)$/.test(file)) continue;
    const path = '/' + file.replaceAll('\\', '/');
    const response = await fetch(site + path);
    assert.equal(response.status, 200, path);
    const css = path.endsWith('.css');
    if (css) assert.ok(html.includes('href="' + path + '"'), path);
    assert.match(response.headers.get('content-type'), css ? /text\/css/ : /javascript/, path);
    assert.ok((await response.text()).trim(), path);
  }

  for (const path of ['/server.js', '/server/config.js', '/scripts/reset-admin.js', '/.env']) {
    const response = await fetch(site + path, { method: 'HEAD' });
    assert.equal(response.status, 404, path);
  }
});
