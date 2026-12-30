import { fail } from './errors.js';
import { createRequire } from 'node:module';
import express from 'express';
import { fileURLToPath } from 'node:url';

export function servePublicFiles(app) {
  app.use('/api', (_req, res) => fail(res, 404, 'Not found.'));

  app.get('/vendor/katex.mjs', (_req, res) =>
    res.sendFile(createRequire(import.meta.url).resolve('katex/dist/katex.mjs')),
  );
  app.get('/healthz', (_req, res) => res.set('Cache-Control', 'no-store').json({ ok: true }));

  app.get(
    ['/', '/index.html', '/app.js', /^\/js\/(?:[a-z-]+\/)*[a-z-]+\.js$/, /^\/css\/[a-z-]+\.css$/],
    express.static(fileURLToPath(new URL('../../public', import.meta.url)), {
      maxAge: 0,
      dotfiles: 'ignore',
      redirect: false,
    }),
  );
}
