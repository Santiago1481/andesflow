'use strict';

const { request, UpstreamError } = require('../../shared/client');
const { CircuitBreaker, CircuitOpenError } = require('../../shared/circuit-breaker');
const { retry } = require('../../shared/retry');

/**
 * Cliente resiliente hacia el servicio de inventario.
 * Combina tres patrones: Timeout + Retry (con backoff) + Circuit Breaker.
 * Los errores 4xx son de negocio: no se reintentan ni cuentan como fallo del servicio.
 */
class InventoryClient {
  constructor({ baseUrl, timeoutMs = 1000, retries = 2, retryDelayMs = 100, breaker } = {}) {
    this.baseUrl = baseUrl;
    this.timeoutMs = timeoutMs;
    this.retries = retries;
    this.retryDelayMs = retryDelayMs;
    this.breaker = breaker || new CircuitBreaker({ name: 'inventory', failureThreshold: 3, resetTimeoutMs: 6000 });
  }

  async #call(method, path, body, requestId) {
    return retry(
      () =>
        this.breaker.exec(async () => {
          const res = await request(method, `${this.baseUrl}${path}`, {
            body,
            headers: requestId ? { 'x-request-id': requestId } : {},
            timeoutMs: this.timeoutMs,
          });
          if (res.status >= 500) throw new UpstreamError(`Inventario respondió ${res.status}`, { status: res.status });
          return res;
        }),
      {
        retries: this.retries,
        baseDelayMs: this.retryDelayMs,
        shouldRetry: (err) => !(err instanceof CircuitOpenError),
      },
    );
  }

  async reserve(productId, quantity, orderId, requestId) {
    return this.#call('POST', `/products/${encodeURIComponent(productId)}/reserve`, { quantity, orderId }, requestId);
  }

  async release(productId, orderId, requestId) {
    return this.#call('POST', `/products/${encodeURIComponent(productId)}/release`, { orderId }, requestId);
  }
}

module.exports = { InventoryClient };
