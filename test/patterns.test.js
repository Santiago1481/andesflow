'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { CircuitBreaker, CircuitOpenError, STATES } = require('../src/shared/circuit-breaker');
const { TTLCache } = require('../src/shared/cache');
const { retry } = require('../src/shared/retry');
const { RateLimiter } = require('../src/shared/rate-limiter');

const fail = async () => { throw new Error('boom'); };
const ok = async () => 'ok';

test('Circuit Breaker: se abre tras N fallos y rechaza de inmediato (fail fast)', async () => {
  let t = 0;
  const cb = new CircuitBreaker({ name: 'x', failureThreshold: 3, resetTimeoutMs: 1000, now: () => t });
  for (let i = 0; i < 3; i += 1) await assert.rejects(cb.exec(fail), /boom/);
  assert.equal(cb.state, STATES.OPEN);
  await assert.rejects(cb.exec(ok), CircuitOpenError);
  assert.equal(cb.totals.rejected, 1);
});

test('Circuit Breaker: pasa a HALF_OPEN y se cierra si la sonda funciona', async () => {
  let t = 0;
  const cb = new CircuitBreaker({ name: 'x', failureThreshold: 1, resetTimeoutMs: 1000, now: () => t });
  await assert.rejects(cb.exec(fail));
  t = 1001;
  assert.equal(await cb.exec(ok), 'ok');
  assert.equal(cb.state, STATES.CLOSED);
});

test('Circuit Breaker: si la sonda falla vuelve a OPEN', async () => {
  let t = 0;
  const cb = new CircuitBreaker({ name: 'x', failureThreshold: 1, resetTimeoutMs: 1000, now: () => t });
  await assert.rejects(cb.exec(fail));
  t = 1500;
  await assert.rejects(cb.exec(fail), /boom/);
  assert.equal(cb.state, STATES.OPEN);
});

test('Cache-Aside: hit, miss, expiración y lectura obsoleta (stale)', () => {
  let t = 0;
  const cache = new TTLCache({ ttlMs: 100, now: () => t });
  assert.equal(cache.get('k'), undefined);
  cache.set('k', 'v');
  assert.equal(cache.get('k'), 'v');
  t = 150;
  assert.equal(cache.get('k'), undefined);
  assert.equal(cache.peekStale('k'), 'v');
  assert.deepEqual(
    { hits: cache.hits, misses: cache.misses, stale: cache.staleServed },
    { hits: 1, misses: 2, stale: 1 },
  );
});

test('Cache: respeta el tamaño máximo expulsando la entrada más antigua', () => {
  const cache = new TTLCache({ ttlMs: 1000, max: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('c'), 3);
});

test('Retry: reintenta hasta tener éxito', async () => {
  let calls = 0;
  const result = await retry(async () => { calls += 1; if (calls < 3) throw new Error('x'); return 'listo'; }, { retries: 3, baseDelayMs: 1 });
  assert.equal(result, 'listo');
  assert.equal(calls, 3);
});

test('Retry: no reintenta cuando shouldRetry lo impide y respeta el máximo', async () => {
  let calls = 0;
  await assert.rejects(retry(async () => { calls += 1; throw new Error('no'); }, { retries: 5, baseDelayMs: 1, shouldRetry: () => false }));
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(retry(async () => { calls += 1; throw new Error('no'); }, { retries: 2, baseDelayMs: 1 }));
  assert.equal(calls, 3);
});

test('Rate Limiter: agota tokens, rechaza y se recupera con el tiempo', () => {
  let t = 0;
  const rl = new RateLimiter({ capacity: 2, refillPerSec: 1, now: () => t });
  assert.equal(rl.take('ip').allowed, true);
  assert.equal(rl.take('ip').allowed, true);
  const denied = rl.take('ip');
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfterSec >= 1);
  t = 1500;
  assert.equal(rl.take('ip').allowed, true);
  assert.equal(rl.take('otra-ip').allowed, true);
});
