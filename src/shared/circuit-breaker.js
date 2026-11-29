'use strict';

const STATES = Object.freeze({ CLOSED: 'CLOSED', OPEN: 'OPEN', HALF_OPEN: 'HALF_OPEN' });

class CircuitOpenError extends Error {
  constructor(name, retryInMs) {
    super(`Circuito abierto para "${name}"`);
    this.name = 'CircuitOpenError';
    this.code = 'circuit_open';
    this.service = name;
    this.retryInMs = retryInMs;
  }
}

/**
 * Patrón Circuit Breaker (Nygard / Azure Architecture Center).
 * CLOSED   -> las llamadas pasan; los fallos consecutivos se cuentan.
 * OPEN     -> se rechaza de inmediato (fail fast) hasta cumplir resetTimeoutMs.
 * HALF_OPEN-> se permite una llamada de prueba: si funciona, vuelve a CLOSED; si falla, a OPEN.
 */
class CircuitBreaker {
  constructor({ name, failureThreshold = 3, resetTimeoutMs = 5000, now = Date.now } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.now = now;
    this.state = STATES.CLOSED;
    this.failures = 0;
    this.openedAt = 0;
    this.probing = false;
    this.totals = { success: 0, failure: 0, rejected: 0 };
  }

  async exec(fn) {
    if (this.state === STATES.OPEN) {
      const elapsed = this.now() - this.openedAt;
      if (elapsed >= this.resetTimeoutMs) {
        this.state = STATES.HALF_OPEN;
        this.probing = false;
      } else {
        this.totals.rejected += 1;
        throw new CircuitOpenError(this.name, this.resetTimeoutMs - elapsed);
      }
    }
    if (this.state === STATES.HALF_OPEN) {
      if (this.probing) {
        this.totals.rejected += 1;
        throw new CircuitOpenError(this.name, 0);
      }
      this.probing = true;
    }
    try {
      const result = await fn();
      this.#onSuccess();
      return result;
    } catch (err) {
      this.#onFailure();
      throw err;
    }
  }

  #onSuccess() {
    this.totals.success += 1;
    this.failures = 0;
    this.probing = false;
    this.state = STATES.CLOSED;
  }

  #onFailure() {
    this.totals.failure += 1;
    this.failures += 1;
    this.probing = false;
    if (this.state === STATES.HALF_OPEN || this.failures >= this.failureThreshold) {
      this.state = STATES.OPEN;
      this.openedAt = this.now();
    }
  }

  snapshot() {
    return { name: this.name, state: this.state, failures: this.failures, ...this.totals };
  }
}

module.exports = { CircuitBreaker, CircuitOpenError, STATES };
