export function log(level, message, details) {
  const safeLevel = ['debug', 'info', 'warn', 'error'].includes(level) ? level : 'info';
  const record = {at: new Date().toISOString(), level: safeLevel, message: String(message).slice(0, 300)};
  if (details && typeof details === 'object') {
    const {requestId, route, status, code} = details;
    Object.assign(record, {requestId, route, status, code});
  }
  const output = JSON.stringify(record);
  (safeLevel === 'error' ? console.error : safeLevel === 'warn' ? console.warn : console.log)(output);
}

export function requestLogger(request, response, next) {
  const started = Date.now();
  response.once('finish', () => log('info', 'http', {
    requestId: request.headers['x-request-id'], route: new URL(request.url, 'http://localhost').pathname,
    status: response.statusCode, durationMs: Date.now() - started
  }));
  next();
}
