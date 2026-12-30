import { production, trustProxy } from '../config.js';
import { fail } from './errors.js';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

export function installMiddleware(app, { sessionFor }) {
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.set('query parser', 'simple');
  app.set('json escape', true);
  if (trustProxy) app.set('trust proxy', 1);
  app.use(
    helmet({
      frameguard: { action: 'deny' },
      strictTransportSecurity: production ? undefined : false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          objectSrc: ["'none'"],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          upgradeInsecureRequests: production ? [] : null,
        },
      },
    }),
  );
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const site = req.get('Sec-Fetch-Site');
    if (site && !['same-origin', 'none'].includes(site))
      return fail(res, 403, 'Same-origin requests only.');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-FeeDesk') !== '1')
      return fail(res, 403, 'Invalid request.');
    if (
      Object.entries(req.query).some(
        ([key, value]) =>
          !/^[a-zA-Z][a-zA-Z0-9]*$/.test(key) ||
          ['constructor', 'prototype'].includes(key) ||
          typeof value !== 'string',
      )
    )
      return fail(res, 400, 'Invalid search parameters.');
    next();
  });

  // Only authenticated admins need a body large enough for a logo canvas.
  // The queued handler checks their session again before writing.
  app.put(
    '/api/settings',
    rateLimit({
      windowMs: 60000,
      limit: 20,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) => fail(res, 429, 'Too many settings updates. Try again in a minute.'),
    }),
    async (req, res, next) => {
      const session = await sessionFor(req);
      if (!session) return fail(res, 401, 'Please sign in.');
      if (!session.isAdmin) return fail(res, 403, 'Administrator permission required.');
      next();
    },
    express.json({ limit: '200kb', inflate: false }),
  );
  const readJson = express.json({ limit: '64kb', inflate: false });
  app.use('/api', (req, res, next) =>
    req.path.startsWith('/exams/') ? next() : readJson(req, res, next),
  );
}
