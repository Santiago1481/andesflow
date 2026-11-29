'use strict';

/**
 * Logger estructurado (una línea JSON por evento).
 * Facilita la observabilidad en la nube (Render, Railway, CloudWatch, etc.).
 */
function makeLogger(service) {
  const emit = (level, msg, extra = {}) => {
    if (process.env.LOG_LEVEL === 'silent') return;
    console.log(JSON.stringify({ ts: new Date().toISOString(), level, svc: service, msg, ...extra }));
  };
  return {
    info: (msg, extra) => emit('info', msg, extra),
    warn: (msg, extra) => emit('warn', msg, extra),
    error: (msg, extra) => emit('error', msg, extra),
  };
}

module.exports = { makeLogger };
