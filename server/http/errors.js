export const fail = (res, status, message) => res.status(status).json({ error: message });

export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err.code === 11000)
    return fail(
      res,
      409,
      err.keyPattern?.nameLower
        ? 'A batch with that name already exists.'
        : 'This record already exists. Refresh the page.',
    );
  if (err.status === 415) return fail(res, 415, 'Unsupported encoding.');
  if (err instanceof URIError) return fail(res, 400, 'Invalid path.');
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'Invalid request.');
  if (err.status === 413) return fail(res, 413, 'The request is too large.');
  if (err.expose && err.status && err.status < 500) return fail(res, err.status, err.message);
  console.error('Request failed', err.name, err.code || '');
  fail(res, 500, 'Could not complete the request. Check the connection and try again.');
}
