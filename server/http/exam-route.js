import express from 'express';
import { fail } from './errors.js';

// No fee cache refresh or global write queue. Question revisions use conditional updates.
export function examRoute(app, { sessionFor }) {
  return (method, path, right, handler) => {
    app[method](
      '/api/exams' + path,
      async (req, res, next) => {
        req.auth = await sessionFor(req);
        if (!req.auth) return fail(res, 401, 'Please sign in.');
        if (right === 'student' ? !req.auth.isStudent : req.auth.isStudent || !req.auth.can(right))
          return fail(res, 403, 'Examination permission required.');
        next();
      },
      ...(method === 'get'
        ? []
        : [
            express.json({
              limit: path === '/questions' || path === '/questions/:id' ? '3mb' : '64kb',
              inflate: false,
            }),
            (req, res, next) =>
              req.body && !Array.isArray(req.body) ? next() : fail(res, 400, 'Expected a JSON object.'),
          ]),
      handler,
    );
  };
}
