'use strict';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Patrón Retry con backoff exponencial y jitter.
 * @param {() => Promise<any>} fn operación a reintentar
 * @param {{retries?: number, baseDelayMs?: number, factor?: number, jitter?: boolean,
 *          shouldRetry?: (err: Error) => boolean}} options
 */
async function retry(fn, { retries = 2, baseDelayMs = 100, factor = 2, jitter = true, shouldRetry = () => true } = {}) {
  let attempt = 0;
  for (;;) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err;
      const backoff = baseDelayMs * factor ** attempt;
      await sleep(jitter ? backoff * (0.5 + Math.random() * 0.5) : backoff);
      attempt += 1;
    }
  }
}

module.exports = { retry, sleep };
