'use strict';

/**
 * Caché en memoria con TTL para el patrón Cache-Aside.
 * - get():       devuelve el valor solo si sigue vigente (cuenta hit/miss).
 * - peekStale(): devuelve el valor aunque haya expirado (degradación elegante cuando el origen falla).
 */
class TTLCache {
  constructor({ ttlMs = 5000, max = 200, now = Date.now } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.now = now;
    this.store = new Map();
    this.hits = 0;
    this.misses = 0;
    this.staleServed = 0;
  }

  get(key) {
    const entry = this.store.get(key);
    if (entry && entry.expiresAt > this.now()) {
      this.hits += 1;
      return entry.value;
    }
    this.misses += 1;
    return undefined;
  }

  peekStale(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    this.staleServed += 1;
    return entry.value;
  }

  set(key, value, ttlMs = this.ttlMs) {
    this.store.delete(key);
    this.store.set(key, { value, expiresAt: this.now() + ttlMs });
    if (this.store.size > this.max) this.store.delete(this.store.keys().next().value);
  }

  delete(key) {
    this.store.delete(key);
  }

  stats() {
    const total = this.hits + this.misses;
    return {
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
      staleServed: this.staleServed,
      hitRatio: total ? Number((this.hits / total).toFixed(2)) : 0,
    };
  }
}

module.exports = { TTLCache };
