'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { App, HttpError, reply } = require('../shared/http');
const { request, UpstreamError } = require('../shared/client');
const { CircuitBreaker, CircuitOpenError } = require('../shared/circuit-breaker');
const { TTLCache } = require('../shared/cache');
const { RateLimiter } = require('../shared/rate-limiter');
const { loadConfig } = require('../shared/config');

const ROUTES = [
  { prefix: '/api/orders', service: 'orders' },
  { prefix: '/api/products', service: 'inventory' },
  { prefix: '/api/notifications', service: 'notifications' },
  { prefix: '/api/events', service: 'broker' },
  { prefix: '/api/dead-letters', service: 'broker' },
];

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

/**
 * API Gateway: punto de entrada único.
 * Aplica enrutamiento, rate limiting, circuit breaker por servicio, caché Cache-Aside con
 * degradación elegante (stale-on-error), agregación de salud y sirve la consola web.
 */
function createGateway({ upstreams, publicDir = path.join(__dirname, 'public'), rate = {}, cacheTtlMs = 5000, breakerOptions = {} }) {
  const app = new App('gateway');
  const breakers = new Map(Object.keys(upstreams).map((name) => [name, new CircuitBreaker({ name, failureThreshold: 3, resetTimeoutMs: 6000, ...breakerOptions })]));
  const cache = new TTLCache({ ttlMs: cacheTtlMs });
  const limiter = new RateLimiter({ capacity: 100, refillPerSec: 20, ...rate });

  async function callUpstream(service, method, upstreamPath, body, id) {
    try {
      return await breakers.get(service).exec(async () => {
        const res = await request(method, `${upstreams[service]}${upstreamPath}`, { body, headers: { 'x-request-id': id }, timeoutMs: 2500 });
        if (res.status >= 500) throw new UpstreamError(`${service} respondió ${res.status}`, { status: res.status, response: res });
        return res;
      });
    } catch (err) {
      if (err instanceof UpstreamError && err.response) return err.response; // se cuenta como fallo, pero se transmite al cliente
      throw err;
    }
  }

  const toReply = (res, extra = {}) => reply(res.status, res.data, extra);

  function failureReply(service, err) {
    if (err instanceof CircuitOpenError) {
      return reply(503, { error: 'circuit_open', service, message: `El servicio ${service} está protegido por el circuit breaker`, retryInMs: err.retryInMs });
    }
    const timeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    return reply(timeout ? 504 : 502, { error: timeout ? 'upstream_timeout' : 'upstream_unavailable', service, message: `No fue posible contactar a ${service}` });
  }

  app.get('/api/status', async () => {
    const services = await Promise.all(
      Object.entries(upstreams).map(async ([name, url]) => {
        const started = Date.now();
        try {
          const res = await request('GET', `${url}/health`, { timeoutMs: 800 });
          return { ...res.data, name, status: res.ok ? 'up' : (res.data && res.data.status) || 'degraded', latencyMs: Date.now() - started, gatewayBreaker: breakers.get(name).snapshot() };
        } catch {
          return { name, status: 'down', latencyMs: null, gatewayBreaker: breakers.get(name).snapshot() };
        }
      }),
    );
    return {
      gateway: { uptimeSec: Math.round((Date.now() - app.startedAt) / 1000), cache: cache.stats(), rateLimited: limiter.rejected },
      services,
    };
  });

  app.post('/api/chaos/:service', async ({ params, body }) => {
    if (!upstreams[params.service]) throw new HttpError(404, 'Servicio desconocido', 'unknown_service');
    const res = await request('POST', `${upstreams[params.service]}/_chaos`, { body, timeoutMs: 1500 });
    return reply(res.status, res.data);
  });

  function serveStatic(pathname) {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.normalize(path.join(publicDir, rel));
    if (!file.startsWith(publicDir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new HttpError(404, 'Recurso no encontrado', 'not_found');
    return reply(200, fs.readFileSync(file), { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  }

  app.fallback = async ({ method, path: pathname, url, body, id, req }) => {
    if (!pathname.startsWith('/api/')) return serveStatic(pathname);

    const client = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local';
    const decision = limiter.take(client);
    if (!decision.allowed) {
      return reply(429, { error: 'rate_limited', message: 'Demasiadas solicitudes, intenta de nuevo en unos segundos' }, { 'retry-after': String(decision.retryAfterSec) });
    }

    const route = ROUTES.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`));
    if (!route) throw new HttpError(404, 'Ruta de API no encontrada', 'not_found');
    const upstreamPath = pathname.slice('/api'.length) + url.search;

    const cacheable = method === 'GET' && route.service === 'inventory';
    if (cacheable) {
      const hit = cache.get(upstreamPath);
      if (hit) return toReply(hit, { 'x-cache': 'HIT' });
    }
    const serveStale = () => {
      const stale = cache.peekStale(upstreamPath);
      return stale ? toReply(stale, { 'x-cache': 'STALE', 'x-degraded': 'true' }) : null;
    };
    try {
      const res = await callUpstream(route.service, method, upstreamPath, body, id);
      if (cacheable && res.status >= 500) {
        const degraded = serveStale(); // degradación elegante: mejor un dato antiguo que un error
        if (degraded) return degraded;
      }
      if (cacheable && res.ok) cache.set(upstreamPath, res);
      return toReply(res, cacheable ? { 'x-cache': 'MISS' } : {});
    } catch (err) {
      const degraded = cacheable ? serveStale() : null;
      return degraded || failureReply(route.service, err);
    }
  };

  app.healthExtras = () => ({ cache: cache.stats() });
  app.breakers = breakers;
  app.cache = cache;
  return app;
}

module.exports = { createGateway };

if (require.main === module) {
  const { ports, urls } = loadConfig();
  createGateway({ upstreams: urls })
    .listen(ports.gateway)
    .then(() => console.log(`gateway escuchando en :${ports.gateway}`));
}
