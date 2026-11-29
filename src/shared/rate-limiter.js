'use strict';

/**
 * Patrón Rate Limiting mediante token bucket por cliente.
 * Protege a los servicios internos ante picos (por ejemplo, campañas de Black Friday).
 */
class RateLimiter {
  constructor({ capacity = 100, refillPerSec = 20, now = Date.now } = {}) {
    this.capacity = capacity;
    this.refillPerSec = refillPerSec;
    this.now = now;
    this.buckets = new Map();
    this.rejected = 0;
  }

  take(key) {
    const t = this.now();
    const bucket = this.buckets.get(key) || { tokens: this.capacity, last: t };
    bucket.tokens = Math.min(this.capacity, bucket.tokens + ((t - bucket.last) / 1000) * this.refillPerSec);
    bucket.last = t;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      this.buckets.set(key, bucket);
      return { allowed: true };
    }
    this.buckets.set(key, bucket);
    this.rejected += 1;
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((1 - bucket.tokens) / this.refillPerSec)) };
  }
}

module.exports = { RateLimiter };
