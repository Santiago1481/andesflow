'use strict';

const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { makeLogger } = require('./logger');

class HttpError extends Error {
  constructor(status, message, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Respuesta explícita (status, cuerpo y cabeceras). El cuerpo puede ser objeto JSON o Buffer. */
class Reply {
  constructor(status, body, headers = {}) {
    this.status = status;
    this.body = body;
    this.headers = headers;
  }
}
const reply = (status, body, headers) => new Reply(status, body, headers);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function compile(path) {
  const keys = [];
  const pattern = path.replace(/:([a-zA-Z]+)/g, (_, key) => {
    keys.push(key);
    return '([^/]+)';
  });
  return { re: new RegExp(`^${pattern}/?$`), keys };
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new HttpError(413, 'Payload demasiado grande', 'payload_too_large');
    chunks.push(chunk);
  }
  if (!chunks.length) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON inválido', 'invalid_json');
  }
}

function send(res, result) {
  const { status, body, headers } = result;
  const base = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-cache,x-degraded,x-request-id' };
  if (Buffer.isBuffer(body)) {
    res.writeHead(status, { ...base, 'content-length': body.length, ...headers });
    res.end(body);
    return;
  }
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    ...base,
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    ...headers,
  });
  res.end(data);
}

/**
 * Micro-framework HTTP sin dependencias.
 * Incluye por defecto: /health (Health Endpoint Monitoring), /_chaos (inyección de fallos para demos)
 * y propagación de x-request-id (trazabilidad entre servicios).
 */
class App {
  constructor(name) {
    this.name = name;
    this.routes = [];
    this.log = makeLogger(name);
    this.startedAt = Date.now();
    this.chaos = { mode: 'ok' };
    this.fallback = null;
    this.healthExtras = () => ({});

    this.get('/health', () => {
      const down = this.chaos.mode === 'down';
      return reply(down ? 503 : 200, {
        status: down ? 'down' : 'up',
        service: name,
        uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
        chaos: this.chaos.mode,
        ...this.healthExtras(),
      });
    });
    this.get('/_chaos', () => this.chaos);
    this.post('/_chaos', ({ body }) => {
      const mode = body && body.mode;
      if (!['ok', 'slow', 'down'].includes(mode)) {
        throw new HttpError(400, 'mode debe ser ok, slow o down', 'invalid_mode');
      }
      this.chaos.mode = mode;
      this.log.warn('chaos_mode_changed', { mode });
      return this.chaos;
    });
  }

  route(method, path, handler) {
    this.routes.push({ method, ...compile(path), handler });
    return this;
  }
  get(path, handler) { return this.route('GET', path, handler); }
  post(path, handler) { return this.route('POST', path, handler); }

  handler() {
    return async (req, res) => {
      const started = Date.now();
      const url = new URL(req.url, 'http://local');
      const id = req.headers['x-request-id'] || randomUUID().slice(0, 8);
      const isControl = url.pathname === '/health' || url.pathname === '/_chaos';
      let result;
      try {
        if (req.method === 'OPTIONS') {
          result = reply(204, undefined, {
            'access-control-allow-methods': 'GET,POST,OPTIONS',
            'access-control-allow-headers': 'content-type,x-request-id',
          });
        } else {
          let matched = null;
          for (const route of this.routes) {
            if (route.method !== req.method) continue;
            const m = route.re.exec(url.pathname);
            if (m) {
              matched = { route, params: Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
              break;
            }
          }
          if (!isControl && this.chaos.mode === 'down') throw new HttpError(503, `${this.name} caído (chaos)`, 'chaos_down');
          if (!isControl && this.chaos.mode === 'slow') await sleep(1500);

          const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readJson(req) : undefined;
          const ctx = {
            req, res, id, url, method: req.method, path: url.pathname,
            query: Object.fromEntries(url.searchParams), params: matched ? matched.params : {}, body,
          };
          let out;
          if (matched) out = await matched.route.handler(ctx);
          else if (this.fallback) out = await this.fallback(ctx);
          else throw new HttpError(404, 'Ruta no encontrada', 'not_found');
          result = out instanceof Reply ? out : reply(200, out);
        }
      } catch (err) {
        const status = err.status || 500;
        if (status >= 500) this.log.error('request_failed', { id, error: err.message });
        result = reply(status, { error: err.code || 'internal_error', message: err.message });
      }
      result.headers = { 'x-request-id': id, ...result.headers };
      send(res, result);
      if (!isControl && url.pathname !== '/api/status') {
        this.log.info('request', { id, method: req.method, path: url.pathname, status: result.status, ms: Date.now() - started });
      }
    };
  }

  listen(port) {
    return new Promise((resolve) => {
      const server = http.createServer(this.handler());
      server.listen(port, () => resolve(server));
    });
  }
}

module.exports = { App, HttpError, Reply, reply, sleep };
