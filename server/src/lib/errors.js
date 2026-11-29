/**
 * Error handling กลาง — รูปแบบ error เดียวกันทั้งระบบ ไม่ expose stack trace
 */
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    if (details) this.details = details;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    const body = { error: err.code, message: err.message };
    if (err.details) body.details = err.details;
    return res.status(err.status).json(body);
  }
  // Prisma known errors → แปลงเป็น 409 ไม่เปิดเผยรายละเอียดภายใน
  if (err && err.code === 'P2002') {
    return res.status(409).json({ error: 'conflict', message: 'resource already exists' });
  }
  if (err && err.code === 'P2025') {
    return res.status(404).json({ error: 'not_found', message: 'resource not found' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'payload_too_large', message: 'request body too large' });
  }
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'invalid_json', message: 'request body must be valid JSON' });
  }
  console.error('[unexpected]', err);
  return res.status(500).json({ error: 'internal_error', message: 'unexpected server error' });
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: 'not_found', message: `no route for ${req.method} ${req.path}` });
}

module.exports = { AppError, asyncHandler, errorHandler, notFoundHandler };
